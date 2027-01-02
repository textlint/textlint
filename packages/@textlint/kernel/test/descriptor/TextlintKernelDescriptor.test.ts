import * as assert from "node:assert";
import { describe, it } from "vitest";
import { createDummyPlugin } from "./helper/dummy-plugin.js";
import { TextlintKernelDescriptor } from "../../src/descriptor/index.js";
import exampleRule from "./helper/example-rule.js";
import fixableExampleRule from "./helper/fixable-example-rule.js";
import { isTxtAST } from "@textlint/ast-tester";

describe("TextlintKernelDescriptor", () => {
    it("example code", () => {
        const descriptors = new TextlintKernelDescriptor({
            plugins: [
                {
                    pluginId: "text",
                    plugin: createDummyPlugin([".txt"])
                },
                {
                    pluginId: "markdown",
                    plugin: createDummyPlugin([".md"])
                }
            ],
            rules: [
                {
                    ruleId: "example",
                    rule: exampleRule
                }
            ],
            filterRules: []
        });
        // available extensions
        assert.deepStrictEqual(descriptors.plugin.availableExtensions, [".txt", ".md"]);
        // get plugin instance
        const markdownProcessor = descriptors.findPluginDescriptorWithExt(".md");
        assert.ok(markdownProcessor !== undefined);
        // rules
        assert.strictEqual(descriptors.rule.lintableDescriptors.length, 1);
    });
    it("parse text with plugin", async () => {
        const descriptors = new TextlintKernelDescriptor({
            plugins: [
                {
                    pluginId: "text",
                    plugin: createDummyPlugin([".txt"])
                },
                {
                    pluginId: "markdown",
                    plugin: createDummyPlugin([".md"])
                }
            ],
            rules: [
                {
                    ruleId: "example",
                    rule: exampleRule
                }
            ],
            filterRules: []
        });
        // available extensions
        assert.deepStrictEqual(descriptors.plugin.availableExtensions, [".txt", ".md"]);
        // get plugin instance
        const markdownProcessor = descriptors.findPluginDescriptorWithExt(".md");
        assert.ok(markdownProcessor !== undefined);
        const markdownPlugin = markdownProcessor.processor.processor(".md");
        const result = await markdownPlugin.preProcess("# Hello World");
        assert.ok(isTxtAST(result));
        assert.strictEqual(result.type, "Document");
    });
    describe("#shallowMerge", () => {
        it("should merge partial arguments", () => {
            const descriptors = new TextlintKernelDescriptor({
                plugins: [
                    {
                        pluginId: "markdown",
                        plugin: createDummyPlugin([".md"])
                    }
                ],
                rules: [
                    {
                        ruleId: "lintable",
                        rule: exampleRule
                    }
                ],
                filterRules: []
            });
            // available extensions
            assert.deepStrictEqual(descriptors.plugin.availableExtensions, [".md"]);
            assert.deepStrictEqual(
                descriptors.rule.descriptors.map((rule) => rule.id),
                ["lintable"]
            );
            const mergedDescriptors = descriptors.shallowMerge({
                plugins: [
                    {
                        pluginId: "text",
                        plugin: createDummyPlugin([".txt"])
                    }
                ],
                rules: [
                    {
                        ruleId: "fixable",
                        rule: fixableExampleRule
                    }
                ]
            });
            assert.deepStrictEqual(mergedDescriptors.plugin.availableExtensions, [".txt"]);
            assert.deepStrictEqual(
                mergedDescriptors.rule.descriptors.map((rule) => rule.id),
                ["fixable"]
            );
        });
    });
    describe("#concat", () => {
        it("should concat descriptor", () => {
            const descriptorA = new TextlintKernelDescriptor({
                configBaseDir: "/path/a/.textlintrc.json",
                plugins: [
                    {
                        pluginId: "markdownA",
                        plugin: createDummyPlugin([".md"]),
                        options: true
                    }
                ],
                rules: [
                    {
                        ruleId: "lintable",
                        rule: exampleRule,
                        options: false
                    }
                ],
                filterRules: []
            });
            const descriptorB = new TextlintKernelDescriptor({
                configBaseDir: "/path/b/.textlintrc.json",
                plugins: [
                    {
                        pluginId: "markdownB",
                        plugin: createDummyPlugin([".md"]),
                        options: true
                    }
                ],
                rules: [
                    {
                        ruleId: "lintable",
                        rule: exampleRule,
                        options: true
                    }
                ],
                filterRules: []
            });

            // available extensions
            const newDescriptor = descriptorA.concat(descriptorB);
            assert.deepStrictEqual(newDescriptor.toJSON(), {
                configBaseDir: "/path/b/.textlintrc.json",
                filterRule: [],
                plugin: [
                    {
                        id: "markdownA",
                        options: {}
                    },
                    {
                        id: "markdownB",
                        options: {}
                    }
                ],
                rule: [
                    {
                        id: "lintable",
                        options: {}
                    }
                ]
            });
        });
    });
    describe("entries", () => {
        const plugin = (id: string, extension: string) => ({ pluginId: id, plugin: createDummyPlugin([extension]) });
        const rule = (ruleId: string) => ({ ruleId, rule: exampleRule, options: { ruleId } });
        const ruleIds = (descriptor?: TextlintKernelDescriptor) => descriptor?.rule.descriptors.map(({ id }) => id);
        const createDescriptor = () =>
            new TextlintKernelDescriptor({
                configBaseDir: "/path",
                rules: [],
                filterRules: [],
                plugins: [plugin("markdown", ".md")],
                entries: [
                    { files: ["a"], rules: [rule("a")], filterRules: [], plugins: [plugin("ts", ".ts")] },
                    { files: ["b", "a"], rules: [rule("b")], filterRules: [], plugins: [] }
                ]
            });
        it("should find the first entry that matches", () => {
            const descriptor = createDescriptor();
            assert.deepStrictEqual(ruleIds(descriptor.findEntry((pattern) => pattern === "a")?.descriptor), ["a"]);
            assert.deepStrictEqual(ruleIds(descriptor.findEntry((pattern) => pattern === "b")?.descriptor), ["b"]);
            assert.strictEqual(
                descriptor.findEntry(() => false),
                undefined
            );
        });
        it("should have the extensions and the rules of all entries", () => {
            const descriptor = createDescriptor();
            assert.deepStrictEqual(descriptor.availableExtensions, [".md", ".ts"]);
            assert.strictEqual(descriptor.hasEnabledRule, true);
            assert.strictEqual(descriptor.withoutEntries().hasEnabledRule, false);
        });
        it("should throw an error when it is converted without choosing an entry", () => {
            const descriptor = createDescriptor();
            assert.throws(() => descriptor.toKernelOptions(), /findEntry/);
            assert.strictEqual(descriptor.entries[0].descriptor.toKernelOptions().configBaseDir, "/path");
            assert.strictEqual(descriptor.withoutEntries().toKernelOptions().plugins?.length, 1);
        });
        it("should concat the other descriptor to every entry", () => {
            const common = new TextlintKernelDescriptor({ rules: [rule("cli")], filterRules: [], plugins: [] });
            const before = common.concat(createDescriptor());
            assert.deepStrictEqual(
                [ruleIds(before), ...before.entries.map((entry) => ruleIds(entry.descriptor))],
                [["cli"], ["cli", "a"], ["cli", "b"]]
            );
            assert.strictEqual(before.entries[0].descriptor.configBaseDir, "/path");
            const after = createDescriptor().concat(common);
            assert.deepStrictEqual(
                [ruleIds(after), ...after.entries.map((entry) => ruleIds(entry.descriptor))],
                [["cli"], ["a", "cli"], ["b", "cli"]]
            );
        });
        it("should have the entries in JSON", () => {
            assert.deepStrictEqual(JSON.parse(JSON.stringify(createDescriptor())).entries[1], {
                files: ["b", "a"],
                rule: [{ id: "b", options: { ruleId: "b" } }],
                filterRule: [],
                plugin: []
            });
        });
    });
});
