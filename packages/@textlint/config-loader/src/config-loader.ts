import { rcFile } from "rc-config-loader";
import { TextLintModuleResolver } from "./textlint-module-resolver.js";
import { loadFilterRules, loadPlugins, loadRules } from "./loader.js";
import type { TextlintRcConfig, TextlintRcConfigRoot } from "./TextlintRcConfig.js";
import { getEntryName, validateFilesOfConfig } from "./config-entries.js";
import type { TextlintConfigDescriptor, TextlintConfigDescriptorEntry } from "./TextlintConfigDescriptor.js";
import { isUtf8 } from "node:buffer";
import fs from "node:fs";

export type TextlintConfigLoaderOptions = {
    cwd?: string;
    /**
     * config file path
     */
    configFilePath?: string;
    /**
     * For debugging
     * custom node_modules directory path
     * Default: undefined = node_modules
     */
    node_modulesDir?: string;
    /**
     * For debugging or hack
     * @unstable
     * @param packages
     */
    preLoadingPackage?: (
        packages: TextlintLoadPackagesFromRawConfigOptions
    ) => TextlintLoadPackagesFromRawConfigOptions;
    /**
     * These definitions replace id to rule module
     * It is useful for replacing specific ruleId with specific rule module.
     * Main use-case is tester.
     */
    testReplaceDefinitions?: {
        rule?: TextlintConfigDescriptor["rules"];
        filterRules?: TextlintConfigDescriptor["filterRules"];
        plugins?: TextlintConfigDescriptor["plugins"];
    };
};
export type TextlintLintConfigLoaderResult =
    | {
          ok: true;
          config: TextlintConfigDescriptor; // Core Option object
          configFilePath: string;
          rawConfig: TextlintRcConfigRoot;
      }
    | {
          // load config error
          ok: false;
          configFilePath?: string;
          rawConfig?: TextlintRcConfigRoot;
          error: {
              message: string;
              errors: Error[];
          };
      };

export type TextlintConfigLoaderRawResult =
    | {
          ok: true;
          configFilePath: string;
          rawConfig: TextlintRcConfigRoot;
      }
    | {
          ok: false;
          error: {
              message: string;
              errors: Error[];
          };
      };
export type TextlintLoadPackagesFromRawConfigOptions = {
    /**
     * Loaded config object
     */
    rawConfig: TextlintRcConfigRoot;
    /**
     * node_modules directory path
     * Default: undefined
     */
    node_moduleDir?: string;
    /**
     * These definitions replace id to rule module
     * It is useful for replacing specific ruleId with specific rule module.
     * Main use-case is testing.
     */
    testReplaceDefinitions?: {
        rule?: TextlintConfigDescriptor["rules"];
        filterRules?: TextlintConfigDescriptor["filterRules"];
        plugins?: TextlintConfigDescriptor["plugins"];
    };
};
export type TextlintLoadPackagesFromRawConfigResult =
    | {
          ok: true;
          config: TextlintConfigDescriptor; // Core Option object
      }
    | {
          // load config error
          ok: false;
          error: {
              message: string;
              errors: Error[];
          };
      };

/**
 * Load packages of one config object
 */
const loadPackagesFromConfigObject = async (
    rawConfig: TextlintRcConfig,
    options: Omit<TextlintLoadPackagesFromRawConfigOptions, "rawConfig">
): Promise<TextlintLoadPackagesFromRawConfigResult> => {
    // Search textlint's module
    const moduleResolver = new TextLintModuleResolver({
        rulesBaseDirectory: options.node_moduleDir
    });
    // rules
    const { rules, rulesError } = await loadRules({
        rulesObject: rawConfig.rules ?? {},
        moduleResolver,
        testReplaceDefinitions: options.testReplaceDefinitions?.rule
    });
    // filterRules
    const { filterRules, filterRulesError } = await loadFilterRules({
        rulesObject: rawConfig.filters ?? {},
        moduleResolver,
        testReplaceDefinitions: options.testReplaceDefinitions?.filterRules
    });
    // plugins
    const { plugins, pluginsError } = await loadPlugins({
        pluginsObject: rawConfig.plugins ?? {},
        moduleResolver,
        testReplaceDefinitions: options.testReplaceDefinitions?.plugins
    });
    if (rulesError) {
        return {
            ok: false,
            error: rulesError
        };
    }
    if (filterRulesError) {
        return {
            ok: false,
            error: filterRulesError
        };
    }
    if (pluginsError) {
        return {
            ok: false,
            error: pluginsError
        };
    }
    const loadedConfig: TextlintConfigDescriptor = {
        rules,
        plugins,
        filterRules
    };
    // TODO: after validation
    return {
        ok: true,
        config: loadedConfig
    };
};
/**
 * Load packages in RawConfig and return loaded config object
 * @param options
 */
export const loadPackagesFromRawConfig = async (
    options: TextlintLoadPackagesFromRawConfigOptions
): Promise<TextlintLoadPackagesFromRawConfigResult> => {
    const { rawConfig, ...loadOptions } = options;
    const validationErrors = validateFilesOfConfig(rawConfig);
    if (validationErrors.length > 0) {
        return {
            ok: false,
            error: {
                message: "textlint config is not valid",
                errors: validationErrors
            }
        };
    }
    if (!Array.isArray(rawConfig)) {
        return loadPackagesFromConfigObject(rawConfig, loadOptions);
    }
    const results = await Promise.all(
        rawConfig.map(async (entry): Promise<TextlintLoadPackagesFromRawConfigResult> => {
            try {
                return await loadPackagesFromConfigObject(entry, loadOptions);
            } catch (error) {
                // A plugin in a list of names throws an error when it is not found
                return {
                    ok: false,
                    error: {
                        message: "Can not load the entry",
                        errors: [error instanceof Error ? error : new Error(String(error))]
                    }
                };
            }
        })
    );
    const entries: TextlintConfigDescriptorEntry[] = [];
    const errors: Error[] = [];
    results.forEach((result, index) => {
        const entry = rawConfig[index];
        if (result.ok) {
            const { rules, plugins, filterRules } = result.config;
            entries.push({ files: entry.files, rules, plugins, filterRules });
        } else {
            errors.push(
                ...result.error.errors.map(
                    (error) => new Error(`${getEntryName(index, entry)}: ${error.message}`, { cause: error })
                )
            );
        }
    });
    if (errors.length > 0) {
        return {
            ok: false,
            error: {
                message: "Can not load the packages of the entries",
                errors
            }
        };
    }
    return {
        ok: true,
        config: {
            rules: [],
            plugins: [],
            filterRules: [],
            entries
        }
    };
};
/**
 *  Load config file and return config object that is loaded rule instance.
 * @param options
 */
export const loadConfig = async (options: TextlintConfigLoaderOptions): Promise<TextlintLintConfigLoaderResult> => {
    const rawResult = await loadRawConfig(options);
    if (!rawResult.ok) {
        return {
            ok: false,
            error: rawResult.error
        };
    }
    const packageOptions = {
        rawConfig: rawResult.rawConfig,
        node_moduleDir: options.node_modulesDir,
        testReplaceDefinitions: options.testReplaceDefinitions
    };
    const result = await loadPackagesFromRawConfig(
        options.preLoadingPackage ? options.preLoadingPackage(packageOptions) : packageOptions
    );
    if (!result.ok) {
        return {
            ok: false,
            configFilePath: rawResult.configFilePath,
            rawConfig: rawResult.rawConfig,
            error: result.error
        };
    }
    return {
        ok: true,
        config: result.config,
        configFilePath: rawResult.configFilePath,
        rawConfig: rawResult.rawConfig
    };
};
/**
 *  Load config file and return parsed config object that is not loaded rule instance
 *  It is just JSON present for config file. Raw data
 * @param options
 */
export const loadRawConfig = async (options: TextlintConfigLoaderOptions): Promise<TextlintConfigLoaderRawResult> => {
    try {
        const results = rcFile<TextlintRcConfigRoot>("textlint", {
            cwd: options.cwd,
            configFileName: options.configFilePath,
            packageJSON: {
                fieldName: "textlint"
            }
        });
        // Not Found
        if (!results) {
            return {
                ok: false,
                error: {
                    message: "textlint config is not found",
                    errors: [
                        new Error(`textlint config is not found

textlint require .textlintrc config file.
The config file define the use of rules.`)
                    ]
                }
            };
        }
        if (results.filePath && fs.existsSync(results.filePath) && !isUtf8(fs.readFileSync(results.filePath))) {
            throw new Error("textlint configuration file must be encoded in UTF-8");
        }
        return {
            ok: true,
            rawConfig: results.config,
            configFilePath: results.filePath
        };
    } catch (error) {
        return {
            ok: false,
            error: {
                message: "textlint config is not found",
                errors: [error instanceof Error ? error : new Error(String(error))]
            }
        };
    }
};
