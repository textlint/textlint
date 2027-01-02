import * as assert from "node:assert";
import { describe, it } from "vitest";
import { isTextlintRulePresetCreator } from "../src/is.js";

describe("isTextlintRulePresetCreator", () => {
    it("accepts a preset with rules and rulesConfig", () => {
        assert.strictEqual(isTextlintRulePresetCreator({ rules: {}, rulesConfig: {} }), true);
    });

    it("rejects values that are not a preset instead of throwing", () => {
        // A preset package with no default export reaches the loader as undefined or null,
        // and the loader reports it with its own "preset should have rules and rulesConfig" error
        for (const value of [null, undefined, 42, "preset", {}, { rules: {} }, { rulesConfig: {} }]) {
            assert.strictEqual(isTextlintRulePresetCreator(value), false);
        }
    });

    it("rejects a preset whose rules or rulesConfig is not an object", () => {
        assert.strictEqual(isTextlintRulePresetCreator({ rules: null, rulesConfig: {} }), false);
        assert.strictEqual(isTextlintRulePresetCreator({ rules: {}, rulesConfig: null }), false);
        assert.strictEqual(isTextlintRulePresetCreator({ rules: [], rulesConfig: {} }), false);
    });
});
