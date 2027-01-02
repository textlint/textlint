import * as path from "node:path";
import { PackageNamePrefix } from "./package-prefix.js";
import { createFullPackageName } from "./textlint-package-name-util.js";
import { tryResolve, tryResolveFromDirectory } from "@textlint/resolver";

// Package specifiers must keep forward slashes, including on Windows.
const withBaseDirectory = (baseDirectory: string, packageName: string): string => {
    return baseDirectory ? path.join(baseDirectory, packageName) : packageName;
};

export interface ConfigModulePrefix {
    CONFIG_PACKAGE_PREFIX: string;
    FILTER_RULE_NAME_PREFIX: string;
    RULE_NAME_PREFIX: string;
    RULE_PRESET_NAME_PREFIX: string;
    PLUGIN_NAME_PREFIX: string;
}

export type TextLintModuleResolverResolveResult = {
    inputModuleName: string;
    moduleName: string;
    filePath: string;
};

/**
 * This class aim to resolve textlint's package name and get the module path.
 *
 * Define
 *
 * - `package` is npm package
 * - `module` is package's main module
 *
 * ## Support
 *
 * - textlint-rule-*
 * - textlint-preset-*
 * - textlint-plugin-*
 * - textlint-config-*
 */
export class TextLintModuleResolver {
    private baseDirectory: string;
    private configBaseDir: string | undefined;
    private cwd: string | undefined;
    private moduleCache = new Map<string, string>();

    constructor(config: {
        /**
         * If it is defined, look for packages only in this directory
         */
        rulesBaseDirectory?: string;
        /**
         * The directory of the config file
         */
        configBaseDir?: string;
        /**
         * The current working directory. Pass it only when there is no config file
         */
        cwd?: string;
    }) {
        /**
         * @type {string} baseDirectory for resolving
         */
        // A relative path is resolved from the current working directory.
        // If the relative path is joined with a package name as is, it is treated as a package name like "node_modules/textlint-rule-x".
        this.baseDirectory = config && config.rulesBaseDirectory ? path.resolve(config.rulesBaseDirectory) : "";
        this.configBaseDir = config.configBaseDir;
        this.cwd = config.cwd;
    }

    tryResolvePackagePath = (modulePath: string): string | null => {
        const cachedFilePath = this.moduleCache.get(modulePath);
        if (cachedFilePath) {
            return cachedFilePath;
        }
        const ret = tryResolve(modulePath, {
            parentModule: "config-loader"
        });
        if (ret) {
            this.moduleCache.set(modulePath, ret);
            return ret;
        }
        return null;
    };

    /**
     * Resolve the first package that is found in `packageNames`.
     *
     * A rule has some possible package names: "textlint-rule-foo", and then "foo".
     * "foo" can be a library that is not a rule, so the order of the names matters.
     *
     * - From the config file: each name is looked up next to textlint, and then from the directory of the config file.
     *   "textlint-rule-foo" of the project is found before the library "foo" next to textlint.
     * - From the current working directory: only after all names are not found in the places above.
     *   The directory can be what the user checks and does not trust,
     *   so a package in it must not replace a package that is found next to textlint.
     */
    private resolveFirstPackage(packageNames: string[]): { moduleName: string; filePath: string } | null {
        for (const moduleName of packageNames) {
            const filePath =
                this.tryResolvePackagePath(withBaseDirectory(this.baseDirectory, moduleName)) ??
                this.tryResolveFrom(this.configBaseDir, moduleName);
            if (filePath) {
                return { moduleName, filePath };
            }
        }
        for (const moduleName of packageNames) {
            const filePath = this.tryResolveFrom(this.cwd, moduleName);
            if (filePath) {
                return { moduleName, filePath };
            }
        }
        return null;
    }

    private tryResolveFrom(directory: string | undefined, packageName: string): string | undefined {
        // The user specified the place of the packages by `rulesBaseDirectory`
        if (this.baseDirectory || !directory) {
            return undefined;
        }
        return tryResolveFromDirectory(packageName, directory);
    }

    /**
     * Take package name, and return path to module.
     * @param {string} packageName
     * @returns {string} return path to module
     */
    resolveRulePackageName(packageName: string): TextLintModuleResolverResolveResult {
        const fullPackageName = createFullPackageName(PackageNamePrefix.rule, packageName);
        // <rule-name> or textlint-rule-<rule-name>
        const result = this.resolveFirstPackage([fullPackageName, packageName]);
        if (result) {
            return { inputModuleName: packageName, ...result };
        }
        throw new ReferenceError(`Failed to load textlint's rule module: "${packageName}" is not found.
See FAQ: https://github.com/textlint/textlint/blob/master/docs/faq/failed-to-load-textlints-module.md
`);
    }

    /**
     * Take package name, and return path to module.
     * @param {string} packageName
     * @returns {string} return path to module
     */
    resolveFilterRulePackageName(packageName: string): TextLintModuleResolverResolveResult {
        const fullPackageName = createFullPackageName(PackageNamePrefix.filterRule, packageName);
        // <rule-name> or textlint-filter-rule-<rule-name> or @scope/<rule-name>
        const result = this.resolveFirstPackage([fullPackageName, packageName]);
        if (result) {
            return { inputModuleName: packageName, ...result };
        }
        throw new ReferenceError(`Failed to load textlint's filter rule module: "${packageName}" is not found.
See FAQ: https://github.com/textlint/textlint/blob/master/docs/faq/failed-to-load-textlints-module.md
`);
    }

    /**
     * Take package name, and return path to module.
     * @param {string} packageName
     * @returns {string} return path to module
     */
    resolvePluginPackageName(packageName: string): TextLintModuleResolverResolveResult {
        const fullPackageName = createFullPackageName(PackageNamePrefix.plugin, packageName);
        // <plugin-name> or textlint-plugin-<rule-name>
        const result = this.resolveFirstPackage([fullPackageName, packageName]);
        if (result) {
            return { inputModuleName: packageName, ...result };
        }
        throw new ReferenceError(`Failed to load textlint's plugin module: "${packageName}" is not found.
See FAQ: https://github.com/textlint/textlint/blob/master/docs/faq/failed-to-load-textlints-module.md
`);
    }

    /**
     * Take package name, and return path to module.
     * @param {string} packageName
     * The user must specify preset- prefix to these `packageName`.
     */
    resolvePresetPackageName(packageName: string): TextLintModuleResolverResolveResult {
        const PREFIX = PackageNamePrefix.rulePreset;
        /* Implementation Note

        preset name is defined in config file:
        In the case, `packageName` is "preset-gizmo"
        TextLintModuleResolver resolve "preset-gizmo" to "textlint-rule-preset-gizmo"
        {
            "rules": {
                "preset-gizmo": {
                    "ruleA": false
                }
            }
        }
         */
        // preset-<name> or textlint-rule-preset-<name>
        // @scope/preset-<name> or @scope/textlint-rule-preset-<name>
        const packageNameWithoutPreset = packageName
            .replace(/^preset-/, "")
            .replace(/^@([^/]+)\/preset-(.*)$/, `@$1/$2`);
        const fullPackageName = createFullPackageName(PREFIX, packageNameWithoutPreset);
        const fullFullPackageName = `${PREFIX}${packageNameWithoutPreset}`;
        const result = this.resolveFirstPackage([
            // textlint-rule-preset-<preset-name>
            fullFullPackageName,
            // @scope/textlint-rule-preset-<preset-name>
            // Try it before the name without the prefix, because that name can be a library that is not a preset
            fullPackageName,
            // <preset-name>
            packageNameWithoutPreset,
            // <package-name>
            packageName
        ]);
        if (result) {
            return { inputModuleName: packageName, ...result };
        }
        throw new ReferenceError(`Failed to load textlint's preset module: "${packageName}" is not found.
See FAQ: https://github.com/textlint/textlint/blob/master/docs/faq/failed-to-load-textlints-module.md
`);
    }

    /**
     * Take Config package name, and return path to module.
     * @param {string} packageName
     * @returns {string} return path to module
     */
    resolveConfigPackageName(packageName: string): string {
        const fullPackageName = createFullPackageName(PackageNamePrefix.config, packageName);
        // <plugin-name> or textlint-config-<rule-name>
        const result = this.resolveFirstPackage([fullPackageName, packageName]);
        if (!result) {
            throw new ReferenceError(`Failed to load textlint's config module: "${packageName}" is not found.
See FAQ: https://github.com/textlint/textlint/blob/master/docs/faq/failed-to-load-textlints-module.md
`);
        }
        return result.filePath;
    }
}
