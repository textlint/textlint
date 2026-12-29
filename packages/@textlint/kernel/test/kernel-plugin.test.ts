import { createPluginStub } from "./helper/ExamplePlugin.js";
import { describe, it } from "vitest";
import { errorRule } from "./helper/ErrorRule.js";
import { TextlintKernel, TextlintPluginCreator, TextlintMessage } from "../src/index";
import * as path from "node:path";
import * as assert from "node:assert";
import { createBinaryPluginStub } from "./helper/BinaryPlugin.js";
import { createAsyncPluginStub } from "./helper/AsyncPlugin.js";
import type { TextlintFixableRuleModule, TextlintRuleReporter } from "@textlint/types";
import { TextlintKernelOptions } from "../src/textlint-kernel-interface";
import { TxtDocumentNode } from "@textlint/ast-node-types";
import { coreFlags, resetFlags } from "@textlint/feature-flag";
import { applyFixesToText } from "@textlint/source-code-fixer";

describe("kernel-plugin", () => {
    describe("binary plugin", () => {
        it("should get dummyText via context.getSource", () => {
            const kernel = new TextlintKernel();
            const expectedSourceText = "This is binary";
            const binaryFilePath = path.join(__dirname, "fixtures/binary/a.out");
            const { plugin } = createBinaryPluginStub({
                // return pseudoText instead of binary content as preProcess result
                dummyText: expectedSourceText
            });
            let isStrCalled = false;
            const rule: TextlintRuleReporter = (context) => {
                const { Syntax, getSource, getFilePath } = context;
                return {
                    [Syntax.Str](node) {
                        const text = getSource(node);
                        const marginText = getSource(node, -1, -1);
                        assert.strictEqual(text, expectedSourceText);
                        assert.strictEqual(marginText, expectedSourceText.slice(1, expectedSourceText.length - 1));
                        const filePath = getFilePath();
                        assert.strictEqual(filePath, binaryFilePath);
                        isStrCalled = true;
                    }
                };
            };
            const options = {
                filePath: binaryFilePath,
                ext: ".out",
                plugins: [{ pluginId: "binary", plugin }],
                rules: [
                    {
                        ruleId: "error",
                        rule
                    }
                ]
            };
            return kernel.lintText("text", options).then((_result) => {
                assert.ok(isStrCalled);
            });
        });
    });
    describe("fixText", () => {
        // replace `foo` with `bar`
        const report: TextlintRuleReporter = (context) => {
            const { Syntax, RuleError, fixer, getSource, report } = context;
            return {
                [Syntax.Str](node) {
                    const index = getSource(node).indexOf("foo");
                    if (index !== -1) {
                        const range = [index, index + "foo".length] as const;
                        report(node, new RuleError("foo", { index, fix: fixer.replaceTextRange(range, "bar") }));
                    }
                }
            };
        };
        const fixRule: TextlintFixableRuleModule = { linter: report, fixer: report };
        const fixText = (text: string, plugin: TextlintPluginCreator, ext: string) => {
            return new TextlintKernel().fixText(text, {
                filePath: `/path/to/file${ext}`,
                ext,
                plugins: [{ pluginId: "example", plugin }],
                rules: [{ ruleId: "fix", rule: fixRule }]
            });
        };
        it("should return the original text if nothing is fixed, when preProcess returns {text, ast}", async () => {
            const { plugin } = createBinaryPluginStub({ dummyText: "Hello" });
            const result = await fixText("<p>Hello</p>", plugin, ".out");
            assert.strictEqual(result.output, "<p>Hello</p>");
            assert.strictEqual(result.applyingMessages.length, 0);
        });
        it("should not apply a fix to a text that the plugin transformed", async () => {
            const { plugin } = createBinaryPluginStub({ dummyText: "foo" });
            const result = await fixText("<p>foo</p>", plugin, ".out");
            assert.strictEqual(result.output, "<p>foo</p>");
            assert.strictEqual(result.applyingMessages.length, 0);
            assert.strictEqual(result.remainingMessages.length, 1);
            assert.strictEqual(result.remainingMessages[0].fix, undefined);
        });
        it("should apply a fix if {text, ast} has the original text", async () => {
            const { plugin } = createBinaryPluginStub({ dummyText: "foo" });
            const result = await fixText("foo", plugin, ".out");
            assert.strictEqual(result.output, "bar");
            assert.strictEqual(result.applyingMessages.length, 1);
        });
        it("should not apply a fix after another fix made the plugin transform the text", async () => {
            // the plugin removes marks, and the first rule inserts a mark
            const { plugin } = createBinaryPluginStub({ transform: (text) => text.replace("[mark]", "") });
            const insertMark: TextlintRuleReporter = (context) => {
                const { Syntax, RuleError, fixer, report } = context;
                return {
                    [Syntax.Str](node) {
                        report(node, new RuleError("mark", { fix: fixer.insertTextBefore(node, "[mark]") }));
                    }
                };
            };
            const result = await new TextlintKernel().fixText("foo", {
                filePath: "/path/to/file.out",
                ext: ".out",
                plugins: [{ pluginId: "example", plugin }],
                rules: [
                    { ruleId: "mark", rule: { linter: insertMark, fixer: insertMark } },
                    { ruleId: "fix", rule: fixRule }
                ]
            });
            assert.strictEqual(result.output, "[mark]foo");
            assert.deepStrictEqual(
                result.applyingMessages.map((message) => message.ruleId),
                ["mark"]
            );
            assert.deepStrictEqual(
                result.remainingMessages.map((message) => message.ruleId),
                ["fix"]
            );
        });
        it("should keep a BOM if {text, ast} has the original text without the BOM", async () => {
            const { plugin } = createBinaryPluginStub({ transform: (text) => text.replace(/^\uFEFF/, "") });
            const result = await fixText("\uFEFFa foo", plugin, ".out");
            assert.strictEqual(result.output, "\uFEFFa bar");
        });
        it("should not apply a fix if the plugin does not support fixes", async () => {
            const { plugin } = createPluginStub({ extensions: [".md"], supportsAutofix: false });
            const result = await fixText("a foo", plugin, ".md");
            assert.strictEqual(result.output, "a foo");
            assert.strictEqual(result.applyingMessages.length, 0);
            assert.strictEqual(result.remainingMessages.length, 1);
            assert.strictEqual(result.remainingMessages[0].fix, undefined);
        });
        it("should apply a fix if the plugin supports fixes", async () => {
            const { plugin } = createPluginStub({ extensions: [".md"], supportsAutofix: true });
            const result = await fixText("a foo", plugin, ".md");
            assert.strictEqual(result.output, "a bar");
            assert.strictEqual(result.applyingMessages.length, 1);
        });
        it("should lint without fix in the messages if the plugin does not support fixes", async () => {
            const lintText = (supportsAutofix?: boolean) =>
                new TextlintKernel().lintText("a foo", {
                    filePath: "/path/to/file.md",
                    ext: ".md",
                    plugins: [
                        {
                            pluginId: "example",
                            plugin: createPluginStub({ extensions: [".md"], supportsAutofix }).plugin
                        }
                    ],
                    rules: [{ ruleId: "fix", rule: fixRule }]
                });
            const unsupported = await lintText(false);
            assert.strictEqual(unsupported.messages.length, 1);
            assert.strictEqual(unsupported.messages[0].fix, undefined);
            const byDefault = await lintText();
            assert.deepStrictEqual(byDefault.messages[0].fix, { range: [2, 5], text: "bar" });
        });
        it("should lint a text that the plugin transformed without fix in the messages", async () => {
            const lintText = (text: string) =>
                new TextlintKernel().lintText(text, {
                    filePath: "/path/to/file.out",
                    ext: ".out",
                    plugins: [{ pluginId: "example", plugin: createBinaryPluginStub({ dummyText: "foo" }).plugin }],
                    rules: [{ ruleId: "fix", rule: fixRule }]
                });
            const transformed = await lintText("<p>foo</p>");
            assert.strictEqual(transformed.messages.length, 1);
            assert.strictEqual(transformed.messages[0].fix, undefined);
            const original = await lintText("foo");
            assert.strictEqual(original.messages.length, 1);
            assert.deepStrictEqual(original.messages[0].fix, { range: [0, 3], text: "bar" });
        });
        it("should keep a BOM if nothing is fixed", async () => {
            const result = await fixText("\uFEFFHello", createPluginStub({ extensions: [".md"] }).plugin, ".md");
            assert.strictEqual(result.output, "\uFEFFHello");
        });
        it("should keep a BOM if the text is fixed", async () => {
            const result = await fixText("\uFEFFa foo", createPluginStub({ extensions: [".md"] }).plugin, ".md");
            assert.strictEqual(result.output, "\uFEFFa bar");
            assert.strictEqual(result.applyingMessages.length, 1);
        });
        it.each([
            { name: "a BOM and a fix", text: "\uFEFFa foo b", expected: "\uFEFFa bar b" },
            { name: "a BOM and fixes in some lines", text: "\uFEFFfoo\n\na foo\n", expected: "\uFEFFbar\n\na bar\n" },
            { name: "a BOM and no fix", text: "\uFEFFHello", expected: "\uFEFFHello" },
            { name: "no BOM", text: "a foo b", expected: "a bar b" }
        ])(
            "should get the same text from lintText and applyFixesToText as from fixText: $name",
            async ({ text, expected }) => {
                const { plugin } = createPluginStub({ extensions: [".md"] });
                const { messages } = await new TextlintKernel().lintText(text, {
                    filePath: "/path/to/file.md",
                    ext: ".md",
                    plugins: [{ pluginId: "example", plugin }],
                    rules: [{ ruleId: "fix", rule: fixRule }]
                });
                assert.strictEqual(applyFixesToText(text, messages), expected);
                assert.strictEqual((await fixText(text, plugin, ".md")).output, expected);
            }
        );
    });
    describe("#constructor", () => {
        it("should receive {} by default", () => {
            const kernel = new TextlintKernel();
            const { plugin, getOptions } = createPluginStub();
            const options = {
                filePath: "/path/to/file.md",
                ext: ".md",
                plugins: [{ pluginId: "example", plugin }],
                rules: [{ ruleId: "error", rule: errorRule }]
            };
            const text = "text";
            return kernel.lintText(text, options).then((_result) => {
                assert.deepStrictEqual(getOptions(), {});
            });
        });
        it("should receive {} when pass `true`", () => {
            const kernel = new TextlintKernel();
            const { plugin, getOptions } = createPluginStub();
            const options = {
                filePath: "/path/to/file.md",
                ext: ".md",
                plugins: [{ pluginId: "example", plugin, options: true }],
                rules: [{ ruleId: "error", rule: errorRule }]
            };
            const text = "text";
            return kernel.lintText(text, options).then((_result) => {
                assert.deepStrictEqual(getOptions(), {});
            });
        });
        it("should receive object when pass plugin's option", () => {
            const kernel = new TextlintKernel();
            const { plugin, getOptions } = createPluginStub();
            const PASS_OPTIONS = { key: "value" };
            const options = {
                filePath: "/path/to/file.md",
                ext: ".md",
                plugins: [{ pluginId: "example", plugin, options: PASS_OPTIONS }],
                rules: [{ ruleId: "error", rule: errorRule }]
            };
            const text = "text";
            return kernel.lintText(text, options).then((_result) => {
                assert.deepStrictEqual(getOptions(), PASS_OPTIONS);
            });
        });
    });
    describe("#processor", () => {
        it("should receive extension", () => {
            const kernel = new TextlintKernel();
            const { plugin, getProcessorArgs } = createPluginStub();
            const options = {
                filePath: "/path/to/file.md",
                ext: ".md",
                plugins: [{ pluginId: "example", plugin }],
                rules: [{ ruleId: "error", rule: errorRule }]
            };
            const text = "text";
            return kernel.lintText(text, options).then((_result) => {
                assert.strictEqual(getProcessorArgs().extension, options.ext);
            });
        });
    });
    describe("#preProcess", () => {
        it("preProcess should be called with text and filePath", () => {
            const kernel = new TextlintKernel();
            const { plugin, getPreProcessArgs } = createPluginStub();
            const options = {
                filePath: "/path/to/file.md",
                ext: ".md",
                plugins: [{ pluginId: "example", plugin }],
                rules: [{ ruleId: "error", rule: errorRule }]
            };
            const text = "text";
            return kernel.lintText(text, options).then((_result) => {
                assert.strictEqual(getPreProcessArgs().text, text);
                assert.strictEqual(getPreProcessArgs().filePath, options.filePath);
            });
        });
        it("preProcess can return {text, ast}", () => {
            const kernel = new TextlintKernel();
            const { plugin, getPreProcessArgs } = createBinaryPluginStub();
            const options = {
                filePath: path.join(__dirname, "fixtures/binary/a.out"),
                ext: ".out",
                plugins: [{ pluginId: "example", plugin }],
                rules: [{ ruleId: "error", rule: errorRule }]
            };
            const text = "text";
            return kernel.lintText(text, options).then((_result) => {
                assert.strictEqual(getPreProcessArgs().text, text);
                assert.strictEqual(getPreProcessArgs().filePath, options.filePath);
            });
        });
        it("preProcess can return {text, ast} --fix", () => {
            const kernel = new TextlintKernel();
            const dummyText = "dummy text";
            const { plugin, getPreProcessArgs } = createBinaryPluginStub({
                dummyText
            });
            const options = {
                filePath: path.join(__dirname, "fixtures/binary/a.out"),
                ext: ".out",
                plugins: [{ pluginId: "example", plugin }],
                rules: [{ ruleId: "error", rule: errorRule }]
            };
            const text = "text";
            return kernel.fixText(text, options).then((_result) => {
                // a rule does not fix the text, so the text of the plugin is not given to preProcess
                assert.strictEqual(getPreProcessArgs().text, text);
                assert.strictEqual(getPreProcessArgs().filePath, options.filePath);
            });
        });
        it("preProcess can return Promise<{text, ast}>", () => {
            const kernel = new TextlintKernel();
            const { plugin, getPreProcessArgs } = createAsyncPluginStub();
            const options = {
                filePath: "/path/to/file.md",
                ext: ".md",
                plugins: [{ pluginId: "example", plugin }],
                rules: [{ ruleId: "error", rule: errorRule }]
            };
            const text = "text";
            return kernel.lintText(text, options).then((_result) => {
                assert.strictEqual(getPreProcessArgs().text, text);
                assert.strictEqual(getPreProcessArgs().filePath, options.filePath);
            });
        });
        it("preProcess can return Promise<{text, ast}> --fix", () => {
            const kernel = new TextlintKernel();
            const { plugin, getPreProcessArgs } = createAsyncPluginStub();
            const options = {
                filePath: "/path/to/file.md",
                ext: ".md",
                plugins: [{ pluginId: "example", plugin }],
                rules: [{ ruleId: "error", rule: errorRule }]
            };
            const text = "text";
            return kernel.fixText(text, options).then((_result) => {
                assert.strictEqual(getPreProcessArgs().text, text);
                assert.strictEqual(getPreProcessArgs().filePath, options.filePath);
            });
        });
        it("should throw error when preProcess invalid AST and runningTesting mode", () => {
            coreFlags.runningTester = true;
            const kernel = new TextlintKernel();

            class InvalidASTProcessor {
                availableExtensions() {
                    return [".out"];
                }

                processor() {
                    return {
                        preProcess() {
                            // THIS IS FOR TESTING
                            return {
                                invalid: "THIS IS NOT TxtAST"
                            } as unknown as TxtDocumentNode;
                        },
                        postProcess(messages: Array<TextlintMessage>, filePath?: string) {
                            return {
                                filePath: filePath ?? "<invalid>",
                                messages
                            };
                        }
                    };
                }
            }

            const InvalidPlugin: TextlintPluginCreator = {
                Processor: InvalidASTProcessor
            };
            const options: TextlintKernelOptions = {
                filePath: path.join(__dirname, "fixtures/binary/a.out"),
                ext: ".out",
                plugins: [
                    {
                        pluginId: "example",
                        plugin: InvalidPlugin
                    }
                ],
                rules: [{ ruleId: "error", rule: errorRule }]
            };
            return assert
                .rejects(() => {
                    return kernel.fixText("text", options);
                }, /example processor return invalid AST object/)
                .finally(() => {
                    resetFlags();
                });
        });
    });
    describe("#postProcess", () => {
        it("postProcess should be called with messages and filePath", () => {
            const kernel = new TextlintKernel();
            const { plugin, getPostProcessArgs } = createPluginStub();
            const options = {
                filePath: "/path/to/file.md",
                ext: ".md",
                plugins: [{ pluginId: "example", plugin }],
                rules: [
                    {
                        ruleId: "error",
                        rule: errorRule,
                        options: {
                            errors: [
                                {
                                    range: [0, 1],
                                    message: "ERROR"
                                }
                            ]
                        }
                    }
                ]
            };
            const text = "text";
            return kernel.lintText(text, options).then((_result) => {
                assert.strictEqual(getPostProcessArgs().messages.length, options.rules[0].options.errors.length);
                assert.strictEqual(getPostProcessArgs().filePath, options.filePath);
            });
        });
    });
});
