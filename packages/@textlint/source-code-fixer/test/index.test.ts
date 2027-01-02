// TOOD: move test from kernel
import { applyFixesToSourceCode, applyFixesToText, revertSourceCode } from "../src/index.js";
import { describe, it } from "vitest";
import * as assert from "node:assert";

describe("source-code-fixer", function () {
    it("should not change if no apply messages", () => {
        const output = applyFixesToText("text", []);
        assert.strictEqual(output, "text");
    });

    it("should preserve a single BOM and ranges when reverting source code", () => {
        const empty = revertSourceCode({ text: "hello", hasBOM: true }, []);
        assert.strictEqual(empty, "\uFEFFhello");

        const original = { text: "foo bar", hasBOM: true };
        const messages = [
            {
                type: "lint" as const,
                ruleId: "r1",
                message: "m1",
                index: 0,
                line: 1,
                column: 1,
                severity: 2,
                fix: { range: [0, 3] as [number, number], text: "FOO" }
            },
            {
                type: "lint" as const,
                ruleId: "r2",
                message: "m2",
                index: 4,
                line: 1,
                column: 5,
                severity: 2,
                fix: { range: [4, 7] as [number, number], text: "BAR" }
            }
        ];
        const applied = applyFixesToSourceCode(original, messages);
        assert.strictEqual(applied.output, "\uFEFFFOO BAR");
        const reverted = revertSourceCode(
            { text: applied.output.slice(1), hasBOM: true },
            applied.applyingMessages
        );
        assert.strictEqual(reverted, "\uFEFFfoo bar");
    });

    it("should not misclassify an embedded U+FEFF as a BOM when reverting", () => {
        const original = { text: "a\uFEFFb", hasBOM: false };
        const messages = [
            {
                type: "lint" as const,
                ruleId: "r1",
                message: "m1",
                index: 0,
                line: 1,
                column: 1,
                severity: 2,
                fix: { range: [0, 1] as [number, number], text: "" }
            },
            {
                type: "lint" as const,
                ruleId: "r2",
                message: "m2",
                index: 2,
                line: 1,
                column: 3,
                severity: 2,
                fix: { range: [2, 3] as [number, number], text: "B" }
            }
        ];
        const applied = applyFixesToSourceCode(original, messages);
        assert.strictEqual(applied.output, "\uFEFFB");
        const reverted = revertSourceCode(
            { text: applied.output, hasBOM: false },
            applied.applyingMessages
        );
        assert.strictEqual(reverted, "a\uFEFFb");
    });
});
