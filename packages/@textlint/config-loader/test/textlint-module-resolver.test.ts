import * as assert from "node:assert";
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterEach, describe, it } from "vitest";
import { clearHooks, registerResolveHook } from "@textlint/resolver";
import { TextLintModuleResolver } from "../src/textlint-module-resolver.js";

describe("TextLintModuleResolver", () => {
    let directory: string | undefined;
    afterEach(() => {
        clearHooks();
        if (directory) {
            rmSync(directory, { recursive: true, force: true });
            directory = undefined;
        }
    });

    it.each([
        ["resolveRulePackageName", "@scope/example", "textlint-rule-example"],
        ["resolveRulePackageName", "@scope/textlint-rule-example", "textlint-rule-example"],
        ["resolveFilterRulePackageName", "@scope/example", "textlint-filter-rule-example"],
        ["resolveFilterRulePackageName", "@scope/textlint-filter-rule-example", "textlint-filter-rule-example"],
        ["resolvePluginPackageName", "@scope/example", "textlint-plugin-example"],
        ["resolvePluginPackageName", "@scope/textlint-plugin-example", "textlint-plugin-example"],
        ["resolvePresetPackageName", "@scope/preset-example", "textlint-rule-preset-example"],
        ["resolvePresetPackageName", "@scope/textlint-rule-preset-example", "textlint-rule-preset-example"],
        ["resolveConfigPackageName", "@scope/example", "textlint-config-example"],
        ["resolveConfigPackageName", "@scope/textlint-config-example", "textlint-config-example"]
    ] as const)("%s resolves %s with exports without a base directory", (method, specifier, packageName) => {
        directory = mkdtempSync(path.join(tmpdir(), "textlint-scoped-"));
        const packageDirectory = path.join(directory, "node_modules", "@scope", packageName);
        mkdirSync(packageDirectory, { recursive: true });
        writeFileSync(path.join(packageDirectory, "package.json"), JSON.stringify({ exports: "./index.cjs" }));
        writeFileSync(path.join(packageDirectory, "index.cjs"), "module.exports = {};\n");
        const requireFromFixture = createRequire(path.join(directory, "fixture.cjs"));
        registerResolveHook((specifier) => ({ url: requireFromFixture.resolve(specifier) }));
        const resolver = new TextLintModuleResolver({});
        const expected = path.join(packageDirectory, "index.cjs");

        const result = resolver[method](specifier);

        assert.strictEqual(typeof result === "string" ? result : result.filePath, expected);
    });

    it.each(["a", "@scope/a"])("resolves %s from an explicit base directory", (specifier) => {
        const baseDirectory = path.join(__dirname, "modules_fixtures");
        const resolver = new TextLintModuleResolver({ rulesBaseDirectory: baseDirectory });
        const expected = path.join(baseDirectory, specifier === "a" ? "" : "@scope", "textlint-rule-a", "index.js");

        const result = resolver.resolveRulePackageName(specifier);

        assert.strictEqual(result.filePath, expected);
    });

    describe("when textlint and the packages are in different places", () => {
        const createProject = (packageNames: string[]) => {
            // realpath: the temporary directory is a symbolic link on macOS
            directory = realpathSync(mkdtempSync(path.join(tmpdir(), "textlint-project-")));
            for (const packageName of packageNames) {
                const packageDirectory = path.join(directory, "node_modules", packageName);
                mkdirSync(packageDirectory, { recursive: true });
                writeFileSync(path.join(packageDirectory, "index.js"), "");
            }
            return directory;
        };
        const inProject = (packageName: string) => path.join(directory!, "node_modules", packageName, "index.js");
        // Emulate the packages that are found from the place of textlint
        const installNextToTextlint = (packageNames: string[]) => {
            registerResolveHook((specifier) =>
                packageNames.includes(specifier) ? { url: `/textlint/${specifier}` } : undefined
            );
        };

        it.each(["configBaseDir", "cwd"])("resolves the package from %s", (option) => {
            const project = createProject(["textlint-rule-foo"]);
            const resolver = new TextLintModuleResolver({ [option]: project });
            assert.strictEqual(resolver.resolveRulePackageName("foo").filePath, inProject("textlint-rule-foo"));
        });

        it("does not look in the current working directory by default", () => {
            const originalCwd = process.cwd();
            process.chdir(createProject(["textlint-rule-foo"]));
            try {
                assert.throws(() => new TextLintModuleResolver({}).resolveRulePackageName("foo"), /is not found/);
            } finally {
                process.chdir(originalCwd);
            }
        });

        it.each(["configBaseDir", "cwd"])("prefers the same package next to textlint to %s", (option) => {
            const project = createProject(["textlint-rule-foo"]);
            installNextToTextlint(["textlint-rule-foo"]);
            const resolver = new TextLintModuleResolver({ [option]: project });
            assert.strictEqual(resolver.resolveRulePackageName("foo").filePath, "/textlint/textlint-rule-foo");
        });

        it("prefers the rule in configBaseDir to a library of the same name next to textlint", () => {
            const project = createProject(["textlint-rule-foo"]);
            installNextToTextlint(["foo"]);
            const resolver = new TextLintModuleResolver({ configBaseDir: project });
            assert.strictEqual(resolver.resolveRulePackageName("foo").filePath, inProject("textlint-rule-foo"));
        });

        it("does not replace any package next to textlint by a package in cwd", () => {
            const project = createProject(["textlint-rule-foo", "textlint-rule-preset-@scope/foo", "@scope/foo"]);
            installNextToTextlint(["foo", "@scope/textlint-rule-preset-foo"]);
            const resolver = new TextLintModuleResolver({ cwd: project });
            assert.strictEqual(resolver.resolveRulePackageName("foo").filePath, "/textlint/foo");
            assert.strictEqual(
                resolver.resolvePresetPackageName("@scope/preset-foo").filePath,
                "/textlint/@scope/textlint-rule-preset-foo"
            );
        });

        it("looks only in rulesBaseDirectory when it is defined", () => {
            const project = createProject(["textlint-rule-foo"]);
            const resolver = new TextLintModuleResolver({
                rulesBaseDirectory: path.join(__dirname, "modules_fixtures"),
                configBaseDir: project,
                cwd: project
            });
            assert.throws(() => resolver.resolveRulePackageName("foo"), /is not found/);
        });
    });
});
