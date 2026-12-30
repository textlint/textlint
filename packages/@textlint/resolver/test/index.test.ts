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
    clearHooks,
} from "../src/index.js";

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
        describe("when the package is in the project of the current working directory", () => {
            const originalCwd = process.cwd();
            let projectDir: string;
            const installPackage = (packageName: string) => {
                const packageDir = path.join(projectDir, "node_modules", packageName);
                fs.mkdirSync(packageDir, { recursive: true });
                fs.writeFileSync(path.join(packageDir, "package.json"), JSON.stringify({ name: packageName }));
                fs.writeFileSync(path.join(packageDir, "index.js"), "");
                return path.join(packageDir, "index.js");
            };
            beforeEach(() => {
                // realpath: the temporary directory is a symbolic link on macOS
                projectDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "textlint-resolver-")));
                process.chdir(projectDir);
            });
            afterEach(() => {
                process.chdir(originalCwd);
                fs.rmSync(projectDir, { recursive: true, force: true });
            });
            it("should resolve the package from the current working directory", () => {
                const expected = installPackage("textlint-rule-only-in-project");
                const result = tryResolve("textlint-rule-only-in-project", { parentModule: "config-loader" });
                assert.strictEqual(result, expected);
            });
            it("should resolve the package from a subdirectory of the project", () => {
                const expected = installPackage("textlint-rule-only-in-project");
                const subDir = path.join(projectDir, "docs");
                fs.mkdirSync(subDir);
                process.chdir(subDir);
                const result = tryResolve("textlint-rule-only-in-project", { parentModule: "config-loader" });
                assert.strictEqual(result, expected);
            });
            it("should prefer the package that is next to textlint", () => {
                const inProject = installPackage("vitest");
                const result = tryResolve("vitest", { parentModule: "config-loader" });
                assert.ok(result);
                assert.notStrictEqual(result, inProject);
            });
            it("should return undefined when the package is in neither place", () => {
                const result = tryResolve("textlint-rule-not-installed", { parentModule: "config-loader" });
                assert.strictEqual(result, undefined);
            });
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
