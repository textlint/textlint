import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "vitest";
import { TextlintKernelDescriptor } from "@textlint/kernel";
import type { TextlintRuleReporter } from "@textlint/types";
import { createLinter } from "../../src/index.js";
import { loadBuiltinPlugins } from "../../src/loader/TextlintrcLoader.js";

// https://github.com/textlint/textlint/issues/281
describe("createLinter with cache and packages of rules", () => {
    let tmpDir: string;
    let ruleCalls: number;
    const writeVersion = (name: string, version: string, dependencies: Record<string, string> = {}) => {
        const packageDir = path.join(tmpDir, "node_modules", name);
        fs.mkdirSync(packageDir, { recursive: true });
        fs.writeFileSync(path.join(packageDir, "package.json"), JSON.stringify({ name, version, dependencies }));
        fs.writeFileSync(path.join(packageDir, "index.js"), "");
    };
    const lint = async () => {
        const rule: TextlintRuleReporter = () => {
            ruleCalls++;
            return {};
        };
        // the same shape as a rule that @textlint/config-loader loads
        const loadedRule = {
            ruleId: "example/rule",
            rule,
            filePath: path.join(tmpDir, "node_modules/textlint-rule-preset-example/index.js")
        };
        const builtin = await loadBuiltinPlugins();
        const linter = createLinter({
            cwd: tmpDir,
            cache: true,
            cacheStrategy: "content",
            cacheLocation: path.join(tmpDir, ".textlintcache"),
            descriptor: builtin.concat(
                new TextlintKernelDescriptor({ rules: [loadedRule], filterRules: [], plugins: [] })
            )
        });
        await linter.lintFiles([path.join(tmpDir, "test.md")]);
    };

    beforeEach(() => {
        ruleCalls = 0;
        tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "textlint-cache-version-"));
        fs.writeFileSync(path.join(tmpDir, "test.md"), "hello\n");
        writeVersion("textlint-rule-preset-example", "1.0.0", { "textlint-rule-example": "^1.0.0" });
        writeVersion("textlint-rule-example", "1.0.0");
    });
    afterEach(() => {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it("should use the cache when no version is changed", async () => {
        await lint();
        await lint();
        assert.strictEqual(ruleCalls, 1);
    });
    it("should lint again when the package is updated", async () => {
        await lint();
        writeVersion("textlint-rule-preset-example", "1.1.0", { "textlint-rule-example": "^1.0.0" });
        await lint();
        assert.strictEqual(ruleCalls, 2);
    });
    it("should lint again when a dependency of the package is updated", async () => {
        await lint();
        writeVersion("textlint-rule-example", "1.1.0");
        await lint();
        assert.strictEqual(ruleCalls, 2);
    });
});
