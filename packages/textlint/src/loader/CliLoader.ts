import { loadPackagesFromRawConfig, loadRawConfig } from "@textlint/config-loader";
import { CliOptions } from "../options.js";
import { TextlintKernelDescriptor, TextlintKernelRule } from "@textlint/kernel";
import { normalizeTextlintPluginKey, normalizeTextlintRuleKey } from "@textlint/utils";
import debug_ from "debug";
import path from "node:path";
import { loadFromDirAsESM } from "../engine/rule-loader.js";

const debug = debug_("textlint:cli-loader");
/**
 * Return the directory to look for the packages of --rule, --preset, and --plugin
 * It is the same as for the packages in the config file. If there is no config file, it is the current working directory.
 */
const getPackageLookupOptions = async (
    cliOptions: CliOptions
): Promise<{ configBaseDir: string } | { cwd: string }> => {
    if (cliOptions.textlintrc) {
        const rawResult = await loadRawConfig({ configFilePath: cliOptions.config });
        if (rawResult.ok) {
            return { configBaseDir: path.dirname(path.resolve(rawResult.configFilePath)) };
        }
    }
    return { cwd: process.cwd() };
};
export const loadCliDescriptor = async (cliOptions: CliOptions) => {
    const rawRules = Object.create(null);
    const rawPlugins = Object.create(null);
    // --rule
    cliOptions.rule?.forEach((rule) => {
        rawRules[normalizeTextlintRuleKey(rule)] = true;
    });
    // --preset
    cliOptions.preset?.forEach((preset) => {
        //:support --preset=jtf-style
        if (preset.includes("preset-")) {
            rawRules[preset] = true;
        } else {
            rawRules[`preset-${preset}`] = true;
        }
    });
    // --plugin
    cliOptions.plugin?.forEach((plugin) => {
        rawPlugins[normalizeTextlintPluginKey(plugin)] = true;
    });
    const hasPackages = Object.keys(rawRules).length > 0 || Object.keys(rawPlugins).length > 0;
    const result = await loadPackagesFromRawConfig({
        ...(hasPackages ? await getPackageLookupOptions(cliOptions) : {}),
        node_moduleDir: cliOptions.rulesBaseDirectory,
        rawConfig: {
            ...(Object.keys(rawRules).length > 0 ? { rules: rawRules } : {}),
            ...(Object.keys(rawPlugins).length > 0 ? { plugins: rawPlugins } : {})
        }
    });
    if (!result.ok) {
        debug("loadPackagesFromRawConfig failed: %o", result);
        throw new Error("Failed to load packages", {
            cause: result.error
        });
    }
    // --rulesdir
    const rulesDirRules: TextlintKernelRule[] = (
        await Promise.all(
            cliOptions.rulesdir?.map((rulesdir) => {
                debug("Loading rules from %o", rulesdir);
                return loadFromDirAsESM(rulesdir);
            }) ?? []
        )
    ).flat();
    const { rules, plugins, filterRules } = result.config;
    return new TextlintKernelDescriptor({
        rules: [...rules, ...rulesDirRules],
        plugins,
        filterRules
    });
};
