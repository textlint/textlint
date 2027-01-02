import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "vitest";
import { TextlintKernelDescriptor } from "@textlint/kernel";
import type { TextlintRuleReporter } from "@textlint/types";
import { createLinter } from "../../src/index.js";
import { loadBuiltinPlugins } from "../../src/loader/TextlintrcLoader.js";

type CacheFixtures = {
    tmpDir: string;
    /** Write the package of a rule with the version */
    writeRulePackage: (version: string, ruleId?: string) => void;
    /** Lint the same file with the cache and the rules in this order, and return whether a rule was called */
    lint: (ruleIds?: string[]) => Promise<boolean>;
};
const it = test.extend<CacheFixtures>({
    tmpDir: async ({ onTestFinished }, use) => {
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "textlint-cache-version-"));
        fs.writeFileSync(path.join(tmpDir, "test.md"), "hello\n");
        onTestFinished(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
        await use(tmpDir);
    },
    writeRulePackage: async ({ tmpDir }, use) => {
        await use((version, ruleId = "example") => {
            const name = `textlint-rule-${ruleId}`;
            const packageDir = path.join(tmpDir, "node_modules", name);
            fs.mkdirSync(packageDir, { recursive: true });
            fs.writeFileSync(path.join(packageDir, "index.js"), "");
            fs.writeFileSync(path.join(packageDir, "package.json"), JSON.stringify({ name, version }));
        });
    },
    lint: async ({ tmpDir }, use) => {
        await use(async (ruleIds = ["example"]) => {
            let isRuleCalled = false;
            // textlint removes duplicated rules, so that each rule needs its own function
            const createRule = (): TextlintRuleReporter => () => {
                isRuleCalled = true;
                return {};
            };
            // the same shape as the rules that @textlint/config-loader loads
            const rules = ruleIds.map((ruleId) => ({
                ruleId,
                rule: createRule(),
                filePath: path.join(tmpDir, `node_modules/textlint-rule-${ruleId}/index.js`)
            }));
            const builtin = await loadBuiltinPlugins();
            const linter = createLinter({
                cwd: tmpDir,
                cache: true,
                cacheStrategy: "content",
                cacheLocation: path.join(tmpDir, ".textlintcache"),
                descriptor: builtin.concat(new TextlintKernelDescriptor({ rules, filterRules: [], plugins: [] }))
            });
            await linter.lintFiles([path.join(tmpDir, "test.md")]);
            return isRuleCalled;
        });
    }
});

// https://github.com/textlint/textlint/issues/281
describe("createLinter with cache and packages of rules", () => {
    it("should use the cache when no version is changed", async ({ writeRulePackage, lint }) => {
        writeRulePackage("1.0.0");
        assert.strictEqual(await lint(), true);
        assert.strictEqual(await lint(), false);
    });
    it("should use the cache when the rules are loaded in another order", async ({ writeRulePackage, lint }) => {
        writeRulePackage("1.0.0", "a");
        writeRulePackage("2.0.0", "b");
        assert.strictEqual(await lint(["a", "b"]), true);
        assert.strictEqual(await lint(["b", "a"]), false);
    });
    it("should lint again when the package is updated", async ({ writeRulePackage, lint }) => {
        writeRulePackage("1.0.0");
        assert.strictEqual(await lint(), true);
        writeRulePackage("1.1.0");
        assert.strictEqual(await lint(), true);
    });
});
