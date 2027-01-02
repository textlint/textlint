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
 * Load packages in RawConfig and return loaded config object
 * @param options
 */
export const loadPackagesFromRawConfig = async (
    options: TextlintLoadPackagesFromRawConfigOptions
): Promise<TextlintLoadPackagesFromRawConfigResult> => {
    // TODO: validation
    // Search textlint's module
    const moduleResolver = new TextLintModuleResolver({
        rulesBaseDirectory: options.node_moduleDir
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
 * `rulesDirs` is the config-file form of `--rulesdir`.
 * A relative directory is next to the config file, not the current directory,
 * so the same config works from any working directory. An absolute path is kept.
 */
export const normalizeRulesDirs = (rawConfig: TextlintRcConfig, configFilePath?: string): TextlintRcConfig => {
    if (rawConfig.rulesDirs === undefined) {
        return rawConfig;
    }
    const dirs = Array.isArray(rawConfig.rulesDirs) ? rawConfig.rulesDirs : [rawConfig.rulesDirs];
    if (!dirs.every((dir) => typeof dir === "string")) {
        throw new Error("rulesDirs should be a string or an array of strings");
    }
    const baseDir = configFilePath ? path.dirname(configFilePath) : process.cwd();
    return {
        ...rawConfig,
        rulesDirs: dirs.map((dir) => (path.isAbsolute(dir) ? dir : path.resolve(baseDir, dir)))
    };
};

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
            rawConfig: normalizeRulesDirs(results.config, results.filePath),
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
