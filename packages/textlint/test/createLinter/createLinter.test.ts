import path from "node:path";
import { describe, it } from "vitest";
import assert from "node:assert";
import { TextlintKernelDescriptor } from "@textlint/kernel";
import textPlugin from "@textlint/textlint-plugin-text";
import { createLinter, loadTextlintrc } from "../../src/index.js";

describe("createLinter", () => {
    it("should load ESM/CJS rules", async () => {
        const descriptor = await loadTextlintrc({
            configFilePath: path.join(__dirname, "fixtures/.textlintrc.json"),
            node_modulesDir: path.join(__dirname, "fixtures/modules")
        });
        const linter = createLinter({
            cwd: path.join(__dirname, "fixtures"),
            descriptor
        });
        const results = await linter.lintText("test", "test.md");
        assert.strictEqual(results.messages.length, 2);
        const hasESMResult = results.messages.some((message) => message.message === "ESM");
        const hasCJSResult = results.messages.some((message) => message.message === "CJS");
        assert.ok(hasESMResult, "ESM");
        assert.ok(hasCJSResult, "CJS");
    });
    describe("linter.lintFiles", () => {
        it("should respect ignore file when linting specific file paths", async () => {
            const descriptor = await loadTextlintrc({
                configFilePath: path.join(__dirname, "fixtures/.textlintrc.json"),
                node_modulesDir: path.join(__dirname, "fixtures/modules")
            });
            const linter = createLinter({
                cwd: path.resolve(__dirname, "fixtures"),
                descriptor,
                ignoreFilePath: path.join(__dirname, "fixtures/.textlintignore")
            });
            // Test with absolute file path - should be ignored
            const ignoredFilePath = path.join(__dirname, "fixtures/test-files/ignored.md");
            const results = await linter.lintFiles([ignoredFilePath]);
            assert.strictEqual(results.length, 0, "ignored file should not be linted");
        });
        it("should lint files that are not ignored", async () => {
            const descriptor = await loadTextlintrc({
                configFilePath: path.join(__dirname, "fixtures/.textlintrc.json"),
                node_modulesDir: path.join(__dirname, "fixtures/modules")
            });
            const linter = createLinter({
                cwd: path.resolve(__dirname, "fixtures"),
                descriptor,
                ignoreFilePath: path.join(__dirname, "fixtures/.textlintignore")
            });
            // Test with absolute file path - should not be ignored
            const testFilePath = path.join(__dirname, "fixtures/test-files/test.md");
            const results = await linter.lintFiles([testFilePath]);
            assert.strictEqual(results.length, 1, "non-ignored file should be linted");
            assert.strictEqual(results[0].messages.length, 4); // ESM + CJS rules for 2 lines
        });

        it("should throw error when searchFiles fails", async () => {
            const descriptor = await loadTextlintrc({
                configFilePath: path.join(__dirname, "fixtures/.textlintrc.json"),
                node_modulesDir: path.join(__dirname, "fixtures/modules")
            });
            const linter = createLinter({
                cwd: path.resolve(__dirname, "fixtures"),
                descriptor
            });
            // Use patterns that will cause searchFiles to fail (non-existent directory with specific pattern)
            const invalidPattern = "/nonexistent/directory/**/*.md";
            try {
                await linter.lintFiles([invalidPattern]);
                assert.fail("Expected lintFiles to throw an error");
            } catch (error) {
                assert.ok(error instanceof Error);
                assert.ok(
                    error.message.includes("Not found target files"),
                    `Expected error message to include 'Not found target files', got: ${error.message}`
                );
            }
        });
    });
    describe("files without an extension", () => {
        const cwd = path.join(__dirname, "fixtures/file-names");
        const createFileNameLinter = (extensions: string[]) => {
            return createLinter({
                cwd,
                descriptor: new TextlintKernelDescriptor({
                    rules: [
                        {
                            ruleId: "example",
                            rule: ({ Syntax, RuleError, report }) => ({
                                [Syntax.Str](node) {
                                    report(node, new RuleError("found"));
                                }
                            })
                        }
                    ],
                    plugins: [{ pluginId: "text", plugin: textPlugin, options: { extensions } }],
                    filterRules: []
                })
            });
        };
        const lintedFiles = async (extensions: string[], patterns: string[]) => {
            const results = await createFileNameLinter(extensions).lintFiles(patterns);
            for (const { messages } of results) {
                assert.strictEqual(messages.length, 1);
            }
            return results.map(({ filePath }) => path.relative(cwd, filePath).replaceAll("\\", "/")).sort();
        };
        it("should lint the file that the plugin supports by the file name", async () => {
            assert.deepStrictEqual(await lintedFiles(["Dockerfile"], ["Dockerfile"]), ["Dockerfile"]);
        });
        it("should find the files in a directory", async () => {
            assert.deepStrictEqual(await lintedFiles(["Dockerfile"], ["."]), ["Dockerfile", "sub/Dockerfile"]);
            assert.deepStrictEqual(await lintedFiles([".example", "Dockerfile"], ["."]), [
                "Dockerfile",
                "sub/Dockerfile",
                "sub/a.example"
            ]);
            assert.deepStrictEqual(await lintedFiles([".example", "Dockerfile"], ["sub/"]), [
                "sub/Dockerfile",
                "sub/a.example"
            ]);
        });
        it("should lint and fix text with the file name", async () => {
            const linter = createFileNameLinter(["Dockerfile"]);
            assert.strictEqual((await linter.lintText("text", "Dockerfile")).messages.length, 1);
            assert.strictEqual((await linter.fixText("text", "dir/Dockerfile")).output, "text");
        });
    });
    describe("linter.fixFiles", () => {
        it("should throw error when searchFiles fails", async () => {
            const descriptor = await loadTextlintrc({
                configFilePath: path.join(__dirname, "fixtures/.textlintrc.json"),
                node_modulesDir: path.join(__dirname, "fixtures/modules")
            });
            const linter = createLinter({
                cwd: path.resolve(__dirname, "fixtures"),
                descriptor
            });
            // Use patterns that will cause searchFiles to fail
            const invalidPattern = "/nonexistent/directory/**/*.md";
            try {
                await linter.fixFiles([invalidPattern]);
                assert.fail("Expected fixFiles to throw an error");
            } catch (error) {
                assert.ok(error instanceof Error);
                assert.ok(
                    error.message.includes("Not found target files"),
                    `Expected error message to include 'Not found target files', got: ${error.message}`
                );
            }
        });
    });
    describe("linter.scanFilePath", () => {
        it("should not use .textlintignore by default", async () => {
            const descriptor = await loadTextlintrc({
                configFilePath: path.join(__dirname, "fixtures/.textlintrc.json"),
                node_modulesDir: path.join(__dirname, "fixtures/modules")
            });
            const linter = createLinter({
                cwd: path.resolve(__dirname, "fixtures"),
                descriptor
                // No ignoreFilePath
            });
            const result = await linter.scanFilePath(path.join(__dirname, "fixtures/test-files/ignored.md"));
            assert.strictEqual(result.status, "ok");
        });
        it("should return 'ignored' if the file path is ignored", async () => {
            const descriptor = await loadTextlintrc({
                configFilePath: path.join(__dirname, "fixtures/.textlintrc.json"),
                node_modulesDir: path.join(__dirname, "fixtures/modules")
            });
            const linter = createLinter({
                cwd: path.resolve(__dirname, "fixtures"),
                descriptor,
                ignoreFilePath: path.join(__dirname, "fixtures/.textlintignore")
            });
            const result = await linter.scanFilePath(path.join(__dirname, "fixtures/test-files/ignored.md"));
            assert.strictEqual(result.status, "ignored");
        });
        it("should return 'ok' if the file path is not ignored", async () => {
            const descriptor = await loadTextlintrc({
                configFilePath: path.join(__dirname, "fixtures/.textlintrc.json"),
                node_modulesDir: path.join(__dirname, "fixtures/modules")
            });
            const linter = createLinter({
                cwd: path.resolve(__dirname, "fixtures"),
                descriptor,
                ignoreFilePath: path.join(__dirname, "fixtures/.textlintignore")
            });
            const result = await linter.scanFilePath(path.join(__dirname, "fixtures/test-files/test.md"));
            assert.strictEqual(result.status, "ok");
        });
    });
});
