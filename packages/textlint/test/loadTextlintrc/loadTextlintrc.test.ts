import assert from "node:assert";
import path from "node:path";
import { describe, it } from "vitest";
import { createLinter, loadTextlintrc } from "../../src/index.js";

const lintWithConfig = async (configFileName: string, text: string, filePath: string) => {
    const descriptor = await loadTextlintrc({
        configFilePath: path.join(__dirname, "fixtures", configFileName)
    });
    const linter = createLinter({
        descriptor: descriptor.shallowMerge({
            rules: [
                {
                    ruleId: "report-strong",
                    rule: (context) => {
                        const { Syntax, RuleError, report } = context;
                        return {
                            [Syntax.Strong](node) {
                                report(node, new RuleError("strong"));
                            }
                        };
                    }
                }
            ]
        })
    });
    const result = await linter.lintText(text, filePath);
    return result.messages.map((message) => message.message);
};

describe("loadTextlintrc", () => {
    it("should not throw TypeError when parameters are empty", async () => {
        assert.doesNotThrow(async () => {
            await loadTextlintrc();
        }, TypeError);
    });
    describe("plugin options", () => {
        // It is strong emphasis only with `cjkFriendlyEmphasis`
        const cjkText = "**強調。**この文";
        it("should apply the options of @textlint/markdown to .md files", async () => {
            const messages = await lintWithConfig("markdown-options.textlintrc.json", cjkText, "test.md");
            assert.deepStrictEqual(messages, ["strong"]);
        });
        it("should apply the options of @textlint/markdown to files of an added extension", async () => {
            const messages = await lintWithConfig("markdown-options.textlintrc.json", cjkText, "test.mdx");
            assert.deepStrictEqual(messages, ["strong"]);
        });
        it("should use the built-in markdown plugin when the config has no plugin for .md files", async () => {
            const config = "text-only.textlintrc.json";
            assert.deepStrictEqual(await lintWithConfig(config, cjkText, "test.md"), []);
            assert.deepStrictEqual(await lintWithConfig(config, "**strong**", "test.md"), ["strong"]);
        });
    });
});
