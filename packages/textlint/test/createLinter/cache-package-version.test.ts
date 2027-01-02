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
    /** Write the package of the rule with the version */
    writeRulePackage: (version: string) => void;
    /** Lint the same file with the cache, and return whether the rule was called */
    lint: () => Promise<boolean>;
};
const it = test.extend<CacheFixtures>({
    tmpDir: async ({ onTestFinished }, use) => {
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "textlint-cache-version-"));
        fs.writeFileSync(path.join(tmpDir, "test.md"), "hello\n");
        onTestFinished(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
        await use(tmpDir);
    },
    writeRulePackage: async ({ tmpDir }, use) => {
        const packageDir = path.join(tmpDir, "node_modules/textlint-rule-example");
        fs.mkdirSync(packageDir, { recursive: true });
        fs.writeFileSync(path.join(packageDir, "index.js"), "");
        await use((version) => {
            fs.writeFileSync(
                path.join(packageDir, "package.json"),
                JSON.stringify({ name: "textlint-rule-example", version })
            );
        });
    },
    lint: async ({ tmpDir }, use) => {
        await use(async () => {
            let isRuleCalled = false;
            const rule: TextlintRuleReporter = () => {
                isRuleCalled = true;
                return {};
            };
            // the same shape as a rule that @textlint/config-loader loads
            const loadedRule = {
                ruleId: "example",
                rule,
                filePath: path.join(tmpDir, "node_modules/textlint-rule-example/index.js")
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
    it("should lint again when the package is updated", async ({ writeRulePackage, lint }) => {
        writeRulePackage("1.0.0");
        assert.strictEqual(await lint(), true);
        writeRulePackage("1.1.0");
        assert.strictEqual(await lint(), true);
    });
});
