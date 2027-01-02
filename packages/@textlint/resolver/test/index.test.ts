import * as assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "vitest";
import {
    registerResolveHook,
    registerImportHook,
    dynamicImport,
    ResolverContext,
    tryResolve,
    tryResolveFromDirectory,
    clearHooks,
} from "../src/index.js";

const installPackage = (projectDir: string, packageName: string) => {
    const packageDir = path.join(projectDir, "node_modules", packageName);
    fs.mkdirSync(packageDir, { recursive: true });
    fs.writeFileSync(path.join(packageDir, "package.json"), JSON.stringify({ name: packageName }));
    fs.writeFileSync(path.join(packageDir, "index.js"), "");
    return path.join(packageDir, "index.js");
};

describe("@secretlint/resolver", () => {
    const myModuleURL = "file:///path/to/my-module.js";
    beforeEach(() => {
        // Define a resolve hook
        const myResolveHook = (specifier: string, _context: ResolverContext) => {
            if (specifier === "my-module") {
                return { url: "file:///path/to/my-module.js" };
            }
            return undefined;
        };

        // Define an import hook
        const myImportHook = async (specifier: string, _context: ResolverContext) => {
            if (specifier === "my-module") {
                return { exports: { default: "My Module" } };
            }
            return undefined;
        };

        // Register the hooks
        registerResolveHook(myResolveHook);
        registerImportHook(myImportHook);
    });
    afterEach(() => {
        clearHooks();
    });

    describe("tryResolve", () => {
        it("should resolve my-module correctly", () => {
            const result = tryResolve("my-module", {
                parentModule: "linter-formatter",
            });
            assert.strictEqual(result, myModuleURL);
        });
        it("should not resolve other-module", () => {
            const result = tryResolve("other-module", {
                parentModule: "linter-formatter",
            });
            assert.ok(!result);
        });
        it("should not look in the current working directory", () => {
            const originalCwd = process.cwd();
            const projectDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "textlint-resolver-")));
            try {
                installPackage(projectDir, "textlint-rule-only-in-project");
                process.chdir(projectDir);
                const result = tryResolve("textlint-rule-only-in-project", { parentModule: "config-loader" });
                assert.strictEqual(result, undefined);
            } finally {
                process.chdir(originalCwd);
                fs.rmSync(projectDir, { recursive: true, force: true });
            }
        });
    });
    describe("tryResolveFromDirectory", () => {
        let projectDir: string;
        beforeEach(() => {
            // realpath: the temporary directory is a symbolic link on macOS
            projectDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "textlint-resolver-")));
        });
        afterEach(() => {
            fs.rmSync(projectDir, { recursive: true, force: true });
        });
        it("should resolve the package from the directory", () => {
            const expected = installPackage(projectDir, "textlint-rule-only-in-project");
            assert.strictEqual(tryResolveFromDirectory("textlint-rule-only-in-project", projectDir), expected);
        });
        it("should resolve the package from a subdirectory of the project", () => {
            const expected = installPackage(projectDir, "textlint-rule-only-in-project");
            const subDir = path.join(projectDir, "docs");
            fs.mkdirSync(subDir);
            assert.strictEqual(tryResolveFromDirectory("textlint-rule-only-in-project", subDir), expected);
        });
        it("should return undefined when the package is not found", () => {
            assert.strictEqual(tryResolveFromDirectory("textlint-rule-not-installed", projectDir), undefined);
        });
        it("should not resolve a file path", () => {
            const filePath = path.join(projectDir, "rule.js");
            fs.writeFileSync(filePath, "");
            assert.strictEqual(tryResolveFromDirectory("./rule.js", projectDir), undefined);
            assert.strictEqual(tryResolveFromDirectory(filePath, projectDir), undefined);
        });
    });
    describe("dynamicImport", () => {
        it("should resolve and import my-module correctly", async () => {
            const result = await dynamicImport("my-module", {
                parentModule: "linter-formatter",
            });
            assert.ok(result.exports);
            assert.strictEqual(result.exports.default, "My Module");
        });
        it("should not resolve and import other-module", async () => {
            await assert.rejects(async () => {
                await dynamicImport("other-module", {
                    parentModule: "linter-formatter",
                });
            });
        });
    });
});
