import { loadConfig } from "@textlint/config-loader";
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

export const loadTextlintrc = async (options?: LoadTextlintrcOptions): Promise<TextlintKernelDescriptor> => {
    return loadDescriptorFromConfig(options, false);
};

// The CLI must not silently skip configured rules when additional rules are given on the command line.
export const loadCliTextlintrc = async (options: LoadTextlintrcOptions): Promise<TextlintKernelDescriptor> => {
    return loadDescriptorFromConfig(options, true);
};

const loadDescriptorFromConfig = async (
    options: LoadTextlintrcOptions | undefined,
    throwOnError: boolean
): Promise<TextlintKernelDescriptor> => {
    const result = await loadConfig({
        configFilePath: options?.configFilePath,
        node_modulesDir: options?.node_modulesDir
    });

    if (!result.ok) {
        debug("loadTextlintrc failed: %o", result);
        const configFilePath = result.configFilePath || options?.configFilePath;
        if (throwOnError && configFilePath) {
            const details = result.error.errors.map((error) => error.message).join("\n");
            throw new Error(`Failed to load textlint config: ${configFilePath}\n${details}`, {
                cause: result.error
            });
        }
        return loadBuiltinPlugins();
    }
    const { rules, plugins, filterRules } = result.config;
    const builtInPlugins = await loadBuiltInPlugins();
    return new TextlintKernelDescriptor({
        rules,
        // The first plugin that supports the file extension is used.
        // Put the configured plugins first, so that their options apply to the files that the built-in plugins support.
        plugins: [...plugins, ...builtInPlugins],
        filterRules,
        configBaseDir: path.dirname(result.configFilePath)
    });
};
