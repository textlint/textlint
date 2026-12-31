import { rcFile } from "rc-config-loader";
import { TextLintModuleResolver } from "./textlint-module-resolver.js";
import { loadFilterRules, loadPlugins, loadRules } from "./loader.js";
import { TextlintRcConfig } from "./TextlintRcConfig.js";
import type { TextlintConfigDescriptor } from "./TextlintConfigDescriptor.js";
import { isUtf8 } from "node:buffer";
import fs from "node:fs";
import path from "node:path";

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
          rawConfig: TextlintRcConfig;
      }
    | {
          // load config error
          ok: false;
          configFilePath?: string;
          rawConfig?: TextlintRcConfig;
          error: {
              message: string;
              errors: Error[];
          };
      };

export type TextlintConfigLoaderRawResult =
    | {
          ok: true;
          configFilePath: string;
          rawConfig: TextlintRcConfig;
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
    rawConfig: TextlintRcConfig;
    /**
     * node_modules directory path
     * If it is defined, packages are looked up only in this directory.
     * Default: undefined
     */
    node_moduleDir?: string;
    /**
     * The directory of the config file.
     * Packages are looked up from the place of textlint, and then from this directory.
     * Default: undefined
     */
    configBaseDir?: string;
    /**
     * The current working directory. Pass it only when there is no config file.
     * Packages are looked up from this directory after they are not found from the place of textlint.
     * Default: undefined
     */
    cwd?: string;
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
 * Load packages in RawConfig and return loaded config object
 * @param options
 */
export const loadPackagesFromRawConfig = async (
    options: TextlintLoadPackagesFromRawConfigOptions
): Promise<TextlintLoadPackagesFromRawConfigResult> => {
    // TODO: validation
    // Search textlint's module
    const moduleResolver = new TextLintModuleResolver({
        rulesBaseDirectory: options.node_moduleDir,
        configBaseDir: options.configBaseDir,
        cwd: options.cwd
    });
    // rules
    const { rules, rulesError } = await loadRules({
        rulesObject: options.rawConfig.rules ?? {},
        moduleResolver,
        testReplaceDefinitions: options.testReplaceDefinitions?.rule
    });
    // filterRules
    const { filterRules, filterRulesError } = await loadFilterRules({
        rulesObject: options.rawConfig.filters ?? {},
        moduleResolver,
        testReplaceDefinitions: options.testReplaceDefinitions?.filterRules
    });
    // plugins
    const { plugins, pluginsError } = await loadPlugins({
        pluginsObject: options.rawConfig.plugins ?? {},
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
        configBaseDir: path.dirname(path.resolve(rawResult.configFilePath)),
        testReplaceDefinitions: options.testReplaceDefinitions
    };
    const result = await loadPackagesFromRawConfig(
        options.preLoadingPackage ? options.preLoadingPackage(packageOptions) : packageOptions
    );
    if (!result.ok) {
        return {
            ok: false,
            configFilePath: rawResult.configFilePath,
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
        const results = rcFile<TextlintRcConfig>("textlint", {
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
