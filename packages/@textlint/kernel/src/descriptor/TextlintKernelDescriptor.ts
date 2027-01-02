import {
    TextlintKernelFilterRule,
    TextlintKernelOptions,
    TextlintKernelPlugin,
    TextlintKernelRule
} from "../textlint-kernel-interface.js";
import { TextlintRuleDescriptors } from "./TextlintRuleDescriptors.js";
import { TextlintPluginDescriptors } from "./TextlintPluginDescriptors.js";
import { TextlintFilterRuleDescriptors } from "./TextlintFilterRuleDescriptors.js";
import {
    createTextlintFilterRuleDescriptors,
    createTextlintPluginDescriptors,
    createTextlintRuleDescriptors
} from "./DescriptorsFactory.js";
import { TextlintPluginDescriptor } from "./TextlintPluginDescriptor.js";

/**
 * Rules, filter rules, and plugins for the files that match `files`.
 * It is a complete set: nothing is added from the other entries or from the descriptor that has the entry.
 */
export interface TextlintKernelDescriptorEntryArgs {
    // glob patterns relative to `configBaseDir`
    files: string[];
    rules: TextlintKernelRule[];
    filterRules: TextlintKernelFilterRule[];
    plugins: TextlintKernelPlugin[];
}

export interface TextlintKernelDescriptorArgs {
    // config base directory
    configBaseDir?: string;
    // If `entries` is defined, `rules`, `filterRules`, and `plugins` are for the files that match no entry
    rules: TextlintKernelRule[];
    filterRules: TextlintKernelFilterRule[];
    plugins: TextlintKernelPlugin[];
    // The first entry that matches a file is used for the file
    entries?: TextlintKernelDescriptorEntryArgs[];
}

export interface TextlintKernelDescriptorEntry {
    readonly files: string[];
    readonly descriptor: TextlintKernelDescriptor;
}

export class TextlintKernelDescriptor {
    readonly rule: TextlintRuleDescriptors;
    readonly filterRule: TextlintFilterRuleDescriptors;
    readonly plugin: TextlintPluginDescriptors;
    readonly configBaseDir?: string;
    /**
     * Descriptors for certain files. It is empty if the same rules and plugins are for every file.
     */
    readonly entries: readonly TextlintKernelDescriptorEntry[];

    constructor(private args: TextlintKernelDescriptorArgs) {
        this.rule = createTextlintRuleDescriptors(args.rules);
        this.filterRule = createTextlintFilterRuleDescriptors(args.filterRules);
        this.plugin = createTextlintPluginDescriptors(args.plugins);
        this.configBaseDir = args.configBaseDir;
        this.entries = (args.entries ?? []).map(({ files, rules, filterRules, plugins }) => {
            return {
                files,
                descriptor: new TextlintKernelDescriptor({
                    configBaseDir: args.configBaseDir,
                    rules,
                    filterRules,
                    plugins
                })
            };
        });
    }

    /**
     * Return available extensions of plugins, including the plugins of all entries
     */
    get availableExtensions(): string[] {
        if (this.entries.length === 0) {
            return this.plugin.availableExtensions;
        }
        return Array.from(
            new Set([
                ...this.plugin.availableExtensions,
                ...this.entries.flatMap((entry) => entry.descriptor.availableExtensions)
            ])
        );
    }

    /**
     * Return true if the descriptor, or one of its entries, has an enabled rule
     */
    get hasEnabledRule(): boolean {
        return (
            this.rule.lintableDescriptors.length > 0 || this.entries.some((entry) => entry.descriptor.hasEnabledRule)
        );
    }

    /**
     * Return the first entry that matches a file.
     * @param isMatch return true if the file matches the glob pattern.
     * The caller matches the path, because it needs Node.js and the kernel also runs in browsers.
     */
    findEntry(isMatch: (pattern: string) => boolean): TextlintKernelDescriptorEntry | undefined {
        return this.entries.find((entry) => entry.files.some((pattern) => isMatch(pattern)));
    }

    /**
     * Return the descriptor for the files that match no entry. It has no entries.
     */
    withoutEntries(): TextlintKernelDescriptor {
        return this.entries.length === 0 ? this : this.shallowMerge({ entries: undefined });
    }

    /**
     * Merge constructor args and partialArgs
     * It shallow merge partialArgs.
     * It means that overwrite own properties by partialArgs.
     * Note: `rules`, `filterRules`, and `plugins` do not change the entries.
     */
    shallowMerge(partialArgs: Partial<TextlintKernelDescriptorArgs>): TextlintKernelDescriptor {
        return new TextlintKernelDescriptor({
            ...this.args,
            ...partialArgs
        });
    }

    /**
     * Concat descriptors
     * If A.concat(B), A is base, B is added
     * Note: withoutDuplicated pick A from [A, B] If A and B have same ruleId.
     * If B has entries, A is added to every entry of B, and the reverse.
     * @param other
     */
    concat(other: TextlintKernelDescriptor): TextlintKernelDescriptor {
        const entries = [
            ...this.entries.map(({ files, descriptor }) => ({ files, ...descriptor.concatArgs(other) })),
            ...other.entries.map(({ files, descriptor }) => ({ files, ...this.concatArgs(descriptor) }))
        ];
        return new TextlintKernelDescriptor({
            configBaseDir: other.configBaseDir ?? this.configBaseDir,
            ...this.concatArgs(other),
            ...(entries.length > 0 ? { entries } : {})
        });
    }

    /**
     * Concat rules, filter rules, and plugins without entries
     */
    private concatArgs(
        other: TextlintKernelDescriptor
    ): Pick<TextlintKernelDescriptorArgs, "rules" | "filterRules" | "plugins"> {
        return {
            rules: this.rule.toKernelRulesFormat().concat(other.rule.toKernelRulesFormat()),
            filterRules: this.filterRule
                .toKernelFilterRulesFormat()
                .concat(other.filterRule.toKernelFilterRulesFormat()),
            plugins: this.plugin.toKernelPluginsFormat().concat(other.plugin.toKernelPluginsFormat())
        };
    }

    /**
     * find PluginDescriptor with extension.
     * This is forward match.
     *
     * If following config of textlint, this method prefer to select MarkdownA for markdown.
     *
     * {
     *     "plugins": [MarkdownA, MarkdownB]
     * }
     *
     * @param extension file extension (e.g. ".md", ".txt")
     */
    findPluginDescriptorWithExt(extension: string): TextlintPluginDescriptor | undefined {
        return this.plugin.findPluginDescriptorWithExt(extension);
    }

    /**
     * Convert descriptor to TextlintKernelOptions
     * If the descriptor has entries, choose the descriptor for a file with `findEntry()` first.
     */
    toKernelOptions(): Pick<TextlintKernelOptions, "configBaseDir" | "rules" | "filterRules" | "plugins"> {
        if (this.entries.length > 0) {
            throw new Error(
                "This descriptor has different rules and plugins for different files. Choose the descriptor for a file with `findEntry()`, or use `createLinter()` of textlint."
            );
        }
        return {
            configBaseDir: this.configBaseDir,
            rules: this.rule.toKernelRulesFormat(),
            filterRules: this.filterRule.toKernelFilterRulesFormat(),
            plugins: this.plugin.toKernelPluginsFormat()
        };
    }

    toJSON() {
        return {
            rule: this.rule.toJSON(),
            filterRule: this.filterRule.toJSON(),
            plugin: this.plugin.toJSON(),
            configBaseDir: this.configBaseDir,
            ...(this.entries.length > 0
                ? {
                      entries: this.entries.map(({ files, descriptor }) => ({
                          files,
                          rule: descriptor.rule.toJSON(),
                          filterRule: descriptor.filterRule.toJSON(),
                          plugin: descriptor.plugin.toJSON()
                      }))
                  }
                : {})
        };
    }
}
