// LICENSE : MIT
"use strict";
import * as assert from "node:assert";
import { describe, it } from "vitest";
import { assertRuledescribe } from "./assert-rule-context.js";
import type { TextlintRuleContext, TextlintRuleError, TextlintRuleModule, TextlintRuleOptions } from "@textlint/types";
import { TextlintRuleSeverityLevelKeys } from "../../src/context/TextlintRuleSeverityLevelKeys.js";
import { TextlintKernel } from "../../src/index.js";
import { createPluginStub } from "../helper/ExamplePlugin.js";

describe("Context", function () {
    it("should receive context and options", function () {
        const kernel = new TextlintKernel();
        const expectedOptions = { key: "value", str: "string", on: true };
        const assertReporter: TextlintRuleModule = (context, options) => {
            assertRuledescribe(context);
            assert.deepEqual(options, expectedOptions);
            return {};
        };
        const rules = [
            {
                ruleId: "example-rule",
                rule: { linter: assertReporter, fixer: assertReporter },
                options: expectedOptions
            }
        ];
        const { plugin } = createPluginStub({
            extensions: [".md"]
        });
        return kernel
            .fixText("string", {
                rules,
                plugins: [{ pluginId: "markdown", plugin }],
                ext: ".md"
            })
            .then((result) => {
                assert.strictEqual(result.messages.length, 0);
            });
    });

    it("context.id should be rule id", function () {
        const kernel = new TextlintKernel();
        const assertReporter: TextlintRuleModule = (context, options) => {
            assert.strictEqual(context.id, "example-rule");
            assert.deepStrictEqual(options, {});
            return {};
        };
        const rules = [
            {
                ruleId: "example-rule",
                rule: { linter: assertReporter, fixer: assertReporter }
            }
        ];
        const { plugin } = createPluginStub({
            extensions: [".md"]
        });
        return kernel
            .fixText("string", {
                rules,
                plugins: [{ pluginId: "markdown", plugin }],
                ext: ".md"
            })
            .then((result) => {
                assert.strictEqual(result.messages.length, 0);
            });
    });
    it("context.options should be {} by default", function () {
        const kernel = new TextlintKernel();
        const assertReporter: TextlintRuleModule = (_, options) => {
            assert.deepStrictEqual(options, {});
            return {};
        };
        const rules = [
            {
                ruleId: "example-rule",
                rule: { linter: assertReporter, fixer: assertReporter }
            }
        ];
        const { plugin } = createPluginStub({
            extensions: [".md"]
        });
        return kernel
            .fixText("string", {
                rules,
                plugins: [{ pluginId: "markdown", plugin }],
                ext: ".md"
            })
            .then((result) => {
                assert.strictEqual(result.messages.length, 0);
            });
    });
    it("context.getConfigBaseDir should return config directory path", function () {
        const kernel = new TextlintKernel();
        const configBaseDir = process.cwd();
        const assertReporter: TextlintRuleModule = (context) => {
            assert.strictEqual(context.getConfigBaseDir(), configBaseDir);
            return {};
        };
        const rules = [
            {
                ruleId: "example-rule",
                rule: { linter: assertReporter, fixer: assertReporter }
            }
        ];
        const { plugin } = createPluginStub({
            extensions: [".md"]
        });
        return kernel
            .lintText("string", {
                rules,
                configBaseDir,
                plugins: [{ pluginId: "markdown", plugin }],
                ext: ".md"
            })
            .then((result) => {
                assert.strictEqual(result.messages.length, 0);
            });
    });

    describe("severity of the reported error", function () {
        const { plugin } = createPluginStub({ extensions: [".md"] });
        const reportWith = (createError: (context: Readonly<TextlintRuleContext>) => TextlintRuleError | object) => {
            const reporter: TextlintRuleModule = (context) => ({
                [context.Syntax.Document](node) {
                    context.report(node, createError(context) as TextlintRuleError);
                }
            });
            return async (options?: TextlintRuleOptions | boolean) => {
                const args = {
                    rules: [{ ruleId: "example-rule", rule: { linter: reporter, fixer: reporter }, options }],
                    plugins: [{ pluginId: "markdown", plugin }],
                    ext: ".md"
                };
                const kernel = new TextlintKernel();
                const lintResult = await kernel.lintText("string", args);
                const fixResult = await kernel.fixText("string", args);
                const severities = lintResult.messages.map((message) => message.severity);
                assert.deepStrictEqual(
                    fixResult.remainingMessages.map((message) => message.severity),
                    severities
                );
                return severities;
            };
        };
        const { info, warning, error } = TextlintRuleSeverityLevelKeys;

        it("should use the severity of RuleError when the config does not have severity", async function () {
            const lint = reportWith(({ RuleError }) => new RuleError("message", { severity: "info" }));
            assert.deepStrictEqual(await lint(), [info]);
            assert.deepStrictEqual(await lint(true), [info]);
            assert.deepStrictEqual(await lint({}), [info]);
            assert.deepStrictEqual(await lint({ allows: ["a"] }), [info]);
        });
        it("should prefer the severity of the config to the severity of RuleError", async function () {
            const lint = reportWith(({ RuleError }) => new RuleError("message", { severity: "info" }));
            assert.deepStrictEqual(await lint({ severity: "error" }), [error]);
            assert.deepStrictEqual(await lint({ severity: "warning" }), [warning]);
        });
        it("should use error when both the config and RuleError do not have severity", async function () {
            const lint = reportWith(({ RuleError }) => new RuleError("message"));
            assert.deepStrictEqual(await lint({}), [error]);
            assert.deepStrictEqual(await lint({ severity: "info" }), [info]);
        });
        it("should ignore an unknown severity of RuleError", async function () {
            const lint = reportWith(
                // @ts-expect-error - Testing an invalid value, a rule on npm passes it
                ({ RuleError }) => new RuleError("message", { severity: "suggestion" })
            );
            assert.deepStrictEqual(await lint({}), [error]);
        });
        it("should not change the severity of a plain object", async function () {
            const lint = reportWith(() => ({ message: "message", severity: info }));
            assert.deepStrictEqual(await lint({}), [info]);
            assert.deepStrictEqual(await lint({ severity: "error" }), [info]);
            const lintWithoutSeverity = reportWith(() => ({ message: "message" }));
            assert.deepStrictEqual(await lintWithoutSeverity({ severity: "info" }), [error]);
        });
    });
});
