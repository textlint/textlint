import { isPerFileConfig, loadConfig } from "@textlint/config-loader";
import { TextlintKernelDescriptor, TextlintKernelPlugin } from "@textlint/kernel";
import path from "node:path";
import debug_ from "debug";

const debug = debug_("textlint:loader:TextlintrcLoader");
export type LoadTextlintrcOptions = {
    /**
     * config file path
     * /path/to/.textlintrc
     */
    configFilePath?: string;
    /**
     * custom node_modules directory
     */
    node_modulesDir?: string;
};
// Built-in plugins should be loaded from same directory with `textlint` package
const loadBuiltInPlugins = async (): Promise<TextlintKernelPlugin[]> => {
    const [{ default: textPlugin }, { default: markdownPlugin }] = await Promise.all([
        import("@textlint/textlint-plugin-text"),
        import("@textlint/textlint-plugin-markdown")
    ]);
    return [
        {
            pluginId: "@textlint/textlint-plugin-text",
            plugin: textPlugin,
            options: true
        },
        {
            pluginId: "@textlint/textlint-plugin-markdown",
            plugin: markdownPlugin,
            options: true
        }
    ];
};

export const loadBuiltinPlugins = async (): Promise<TextlintKernelDescriptor> => {
    return new TextlintKernelDescriptor({
        rules: [],
        filterRules: [],
        plugins: await loadBuiltInPlugins()
    });
};

/**
 * Load a config file, and return its descriptor.
 * It throws an error if a config that has `files` is not valid, or a package in the config is not loaded.
 */
export const loadTextlintrc = async (options?: LoadTextlintrcOptions): Promise<TextlintKernelDescriptor> => {
    const result = await loadConfig({
        configFilePath: options?.configFilePath,
        node_modulesDir: options?.node_modulesDir
    });

    if (!result.ok) {
        debug("loadTextlintrc failed: %o", result);
        // Without an error, the files that match the entry would be linted by wrong rules, or by no rule
        if (isPerFileConfig(result.rawConfig)) {
            throw new Error(
                [
                    `Failed to load ${result.configFilePath}: ${result.error.message}`,
                    ...result.error.errors.map((error) => `- ${error.message}`)
                ].join("\n"),
                { cause: result.error }
            );
        }
        return loadBuiltinPlugins();
    }
    const { rules, plugins, filterRules, entries } = result.config;
    const builtInPlugins = await loadBuiltInPlugins();
    return new TextlintKernelDescriptor({
        rules,
        // The first plugin that supports the file extension is used.
        // Put the configured plugins first, so that their options apply to the files that the built-in plugins support.
        plugins: [...plugins, ...builtInPlugins],
        filterRules,
        configBaseDir: path.dirname(result.configFilePath),
        entries: entries?.map((entry) => ({ ...entry, plugins: [...entry.plugins, ...builtInPlugins] }))
    });
};
