import * as assert from "node:assert";
import { afterAll, beforeAll, describe, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { scanFilePath, searchFiles } from "../../src/util/find-util.js";

const testDir = path.resolve(__dirname, "fixtures/find-util");
const test2Dir = path.resolve(__dirname, "fixtures/(find-util)");
describe("find-util", () => {
    describe("searchFiles", () => {
        it("should find files with relative path pattern", async () => {
            const patterns = ["dir/**/*.md"];
            const files = await searchFiles(patterns, { cwd: testDir });
            assert.ok(files.ok);
            assert.deepStrictEqual(files.items.sort(), [
                path.resolve(testDir, "dir/ignored.md"),
                path.resolve(testDir, "dir/subdir/test.md"),
                path.resolve(testDir, "dir/test.md")
            ]);
        });
        it("should find files with absolute path pattern", async () => {
            const patterns = ["dir/**/*.md"];
            const files = await searchFiles(patterns, { cwd: testDir });
            assert.ok(files.ok);
            assert.deepStrictEqual(files.items.sort(), [
                path.resolve(testDir, "dir/ignored.md"),
                path.resolve(testDir, "dir/subdir/test.md"),
                path.resolve(testDir, "dir/test.md")
            ]);
        });
        it("should find dot files", async () => {
            const patterns = ["dir/**/*.md"];
            const files = await searchFiles(patterns, { cwd: testDir });
            assert.ok(files.ok);
            assert.deepStrictEqual(files.items.sort(), [
                path.resolve(testDir, "dir/ignored.md"),
                path.resolve(testDir, "dir/subdir/test.md"),
                path.resolve(testDir, "dir/test.md")
            ]);
        });
        it("should find files with multiple path patterns", async () => {
            const patterns = ["dir/**/*.md", "ignored/**/*.md"];
            const files = await searchFiles(patterns, { cwd: testDir });
            assert.ok(files.ok);
            assert.deepStrictEqual(files.items.sort(), [
                path.resolve(testDir, "dir/ignored.md"),
                path.resolve(testDir, "dir/subdir/test.md"),
                path.resolve(testDir, "dir/test.md"),
                path.resolve(testDir, "ignored/subdir/test.md"),
                path.resolve(testDir, "ignored/test.md")
            ]);
        });
        it("should find files with multiple path patterns and ignore patterns in the directory includes ( and )", async () => {
            const patterns = ["dir/**/*.md", "ignored/**/*.md"];
            const files = await searchFiles(patterns, { cwd: test2Dir });
            assert.ok(files.ok);
            assert.deepStrictEqual(files.items.sort(), [
                path.resolve(test2Dir, "dir/ignored.md"),
                path.resolve(test2Dir, "dir/subdir/test.md"),
                path.resolve(test2Dir, "dir/test.md"),
                path.resolve(test2Dir, "ignored/subdir/test.md"),
                path.resolve(test2Dir, "ignored/test.md")
            ]);
        });
        describe("when specify `ignoreFilePath` option", () => {
            it("should find files with relative path patterns", async () => {
                const patterns = ["**/*.md"];
                const files = await searchFiles(patterns, {
                    cwd: testDir,
                    ignoreFilePath: ".textlintignore"
                });
                assert.ok(files.ok);
                assert.deepStrictEqual(files.items.sort(), [
                    path.resolve(testDir, "dir/subdir/test.md"),
                    path.resolve(testDir, "dir/test.md")
                ]);
            });
            it("should find files with absolute path patterns", async () => {
                const patterns = ["**/*.md"];
                const files = await searchFiles(patterns, {
                    cwd: testDir,
                    ignoreFilePath: ".textlintignore"
                });
                assert.ok(files.ok);
                assert.deepStrictEqual(files.items.sort(), [
                    path.resolve(testDir, "dir/subdir/test.md"),
                    path.resolve(testDir, "dir/test.md")
                ]);
            });
            it("should support file paths", async () => {
                const patterns = ["ignored/test.md", "dir/test.md"];
                const files = await searchFiles(patterns, {
                    cwd: testDir,
                    ignoreFilePath: ".textlintignore"
                });
                assert.ok(files.ok);
                assert.deepStrictEqual(files.items.sort(), [path.resolve(testDir, "dir/test.md")]);
            });
            // Issue: https://github.com/textlint/textlint/issues/1408
            it("should respect ignore file if pattern is absolute file path", async () => {
                const patterns = [path.resolve(testDir, "ignored/test.md")];
                const files = await searchFiles(patterns, {
                    cwd: testDir,
                    ignoreFilePath: ".textlintignore"
                });
                assert.ok(files.ok);
                assert.deepStrictEqual(files.items.sort(), []);
            });
            it("should respect ignore file if pattern is relative file path", async () => {
                const patterns = ["ignored/test.md"];
                const files = await searchFiles(patterns, {
                    cwd: testDir,
                    ignoreFilePath: ".textlintignore"
                });
                assert.ok(files.ok);
                assert.deepStrictEqual(files.items.sort(), []);
            });
            it("should respect ignore file in the directory includes ( and )", async () => {
                const patterns = ["dir/**/*.md", "ignored/**/*.md"];
                const files = await searchFiles(patterns, {
                    cwd: test2Dir,
                    ignoreFilePath: ".textlintignore"
                });
                assert.ok(files.ok);
                assert.deepStrictEqual(files.items.sort(), [
                    path.resolve(test2Dir, "dir/subdir/test.md"),
                    path.resolve(test2Dir, "dir/test.md")
                ]);
            });
            it("should respect ignore file in the directory includes ( and ) if ignoreFilePath is absolute", async () => {
                const patterns = ["**/*.md"];
                const files = await searchFiles(patterns, {
                    cwd: test2Dir,
                    ignoreFilePath: path.resolve(test2Dir, ".textlintignore")
                });
                assert.ok(files.ok);
                assert.deepStrictEqual(files.items.sort(), [
                    path.resolve(test2Dir, "README.md"),
                    path.resolve(test2Dir, "dir/subdir/test.md"),
                    path.resolve(test2Dir, "dir/test.md")
                ]);
            });
        });
    });
    describe("searchFiles in a directory that has dot files, directories to ignore, and links", () => {
        let rootDir: string;
        let cwd: string;
        const search = async (patterns: string[], ignorePatterns?: string[]) => {
            const ignoreFilePath = path.join(rootDir, ".textlintignore");
            if (ignorePatterns) {
                fs.writeFileSync(ignoreFilePath, ignorePatterns.join("\n"));
            }
            const result = await searchFiles(patterns, {
                cwd,
                ignoreFilePath: ignorePatterns ? ignoreFilePath : undefined
            });
            assert.ok(result.ok);
            return result.items.map((filePath) => path.relative(cwd, filePath).split(path.sep).join("/")).sort();
        };
        beforeAll(() => {
            rootDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "textlint-find-util-")));
            cwd = path.join(rootDir, "cwd");
            const files = [
                "README.md",
                ".dot.md",
                ".dot-dir/test.md",
                "docs/test.md",
                "docs/.dot.md",
                "docs/.dot-dir/test.md",
                "docs/sub/test.md",
                "docs/[id].md",
                "docs/(group)/test.md",
                "node_modules/pkg/README.md",
                "docs/node_modules/pkg/README.md",
                ".git/test.md"
            ];
            for (const file of files) {
                const filePath = path.join(cwd, file);
                fs.mkdirSync(path.dirname(filePath), { recursive: true });
                fs.writeFileSync(filePath, "text\n");
            }
        });
        afterAll(() => {
            fs.rmSync(rootDir, { recursive: true, force: true });
        });
        it("should find dot files and files in dot directories", async () => {
            assert.deepStrictEqual(await search(["**/*.md"]), [
                ".dot-dir/test.md",
                ".dot.md",
                "README.md",
                "docs/(group)/test.md",
                "docs/.dot-dir/test.md",
                "docs/.dot.md",
                "docs/[id].md",
                "docs/sub/test.md",
                "docs/test.md"
            ]);
            assert.deepStrictEqual(await search(["*.md"]), [".dot.md", "README.md"]);
            assert.deepStrictEqual(await search(["docs/sub/**"]), ["docs/sub/test.md"]);
            // `*/**` is for the files in the directories of `docs`, not for the files in `docs`
            assert.deepStrictEqual(await search(["docs/*/**"]), [
                "docs/(group)/test.md",
                "docs/.dot-dir/test.md",
                "docs/sub/test.md"
            ]);
            assert.deepStrictEqual(await search(["docs/.dot-dir/**", "docs/s*/**"]), [
                "docs/.dot-dir/test.md",
                "docs/sub/test.md"
            ]);
        });
        it("should not find files in node_modules and .git", async () => {
            assert.deepStrictEqual(await search(["docs/**/README.md", "README.md"]), ["README.md"]);
            const result = await searchFiles(["node_modules/pkg/README.md", ".git/test.md"], { cwd });
            assert.deepStrictEqual(result, { ok: true, items: [] });
        });
        it("should find a file by an absolute path and by a path with `./`", async () => {
            assert.deepStrictEqual(await search([path.join(cwd, "docs/test.md"), "./README.md"]), [
                "README.md",
                "docs/test.md"
            ]);
        });
        it("should find a file once when patterns match the same file", async () => {
            assert.deepStrictEqual(await search(["docs/test.md", "docs/*.md", "docs/test.md"]), [
                "docs/.dot.md",
                "docs/[id].md",
                "docs/test.md"
            ]);
        });
        it("should find a file that has `[` and `]` in its name by a pattern that escapes them", async () => {
            assert.deepStrictEqual(await search(["docs/\\[id\\].md"]), ["docs/[id].md"]);
            assert.deepStrictEqual(await search(["docs/\\[id\\].md", "docs/[id].md"]), ["docs/[id].md"]);
        });
        it("should support extglob in patterns", async () => {
            assert.deepStrictEqual(await search(["docs/+(test|other).md"]), ["docs/test.md"]);
            // `!(...)` matches the names in `docs` only, not the files in its directories
            assert.deepStrictEqual(await search(["docs/!(test).md"]), ["docs/.dot.md", "docs/[id].md"]);
        });
        it("should search the root directory for an absolute pattern that starts with a wildcard", async () => {
            const result = await searchFiles(["/README-not-in-the-root-directory*.md"], { cwd });
            assert.deepStrictEqual(result, { ok: false, errors: [{ type: "SearchFilesNoTargetFileError" }] });
            assert.deepStrictEqual(await search([`${cwd.split(path.sep).join("/")}/*.md`]), [".dot.md", "README.md"]);
        });
        it("should support braces in patterns", async () => {
            assert.deepStrictEqual(await search(["{docs/sub,.dot-dir}/*.md"]), [
                ".dot-dir/test.md",
                "docs/sub/test.md"
            ]);
        });
        it("should not find files when the pattern is a directory", async () => {
            const result = await searchFiles(["docs"], { cwd });
            assert.deepStrictEqual(result, { ok: false, errors: [{ type: "SearchFilesNoTargetFileError" }] });
        });
        it("should compare an ignore pattern with the path from cwd", async () => {
            // `test.md` is not `docs/test.md`
            assert.deepStrictEqual(await search(["docs/*.md", "README.md"], ["test.md", "README.md"]), [
                "docs/.dot.md",
                "docs/[id].md",
                "docs/test.md"
            ]);
            assert.deepStrictEqual(await search(["docs/*.md"], ["**/test.md", "./docs/.dot.md"]), ["docs/[id].md"]);
        });
        it("should ignore dot files with an ignore pattern", async () => {
            assert.deepStrictEqual(await search(["**/*.md"], ["docs/**", "*.md"]), [".dot-dir/test.md"]);
        });
        it("should not ignore the files of a directory when the ignore pattern is the directory", async () => {
            assert.deepStrictEqual(await search(["docs/sub/*.md"], ["docs/sub", "docs/"]), ["docs/sub/test.md"]);
        });
        it("should ignore a directory that has `(` and `)` in its name", async () => {
            assert.deepStrictEqual(await search(["docs/**/test.md"], ["docs/(group)/**"]), [
                "docs/.dot-dir/test.md",
                "docs/sub/test.md",
                "docs/test.md"
            ]);
        });
        it("should not treat `!` of an ignore pattern as a negation", async () => {
            assert.deepStrictEqual(await search(["*.md"], ["*.md", "!README.md"]), []);
            assert.deepStrictEqual(await search(["*.md"], ["!README.md"]), [".dot.md", "README.md"]);
        });
        it("should ignore a file by an absolute ignore pattern", async () => {
            const absoluteIgnorePattern = path.join(cwd, "docs/**").split(path.sep).join("/");
            assert.deepStrictEqual(await search(["**/*.md"], [absoluteIgnorePattern]), [
                ".dot-dir/test.md",
                ".dot.md",
                "README.md"
            ]);
        });
        it.skipIf(process.platform === "win32")(
            "should find a link to a file, and files of a linked directory only by the path of the link",
            async () => {
                fs.symlinkSync("../test.md", path.join(cwd, "docs/sub/file-link.md"));
                fs.symlinkSync("..", path.join(cwd, "docs/sub/dir-link"));
                try {
                    assert.deepStrictEqual(await search(["docs/sub/**/*.md"]), [
                        "docs/sub/file-link.md",
                        "docs/sub/test.md"
                    ]);
                    assert.deepStrictEqual(await search(["docs/sub/dir-link/*.md"]), [
                        "docs/sub/dir-link/.dot.md",
                        "docs/sub/dir-link/[id].md",
                        "docs/sub/dir-link/test.md"
                    ]);
                } finally {
                    fs.rmSync(path.join(cwd, "docs/sub/file-link.md"));
                    fs.rmSync(path.join(cwd, "docs/sub/dir-link"));
                }
            }
        );
    });
    describe("scanFilePath", () => {
        it("should return 'ok' if the path is not ignored", async () => {
            const notIgnoreFilePath = path.resolve(testDir, "dir/test.md");
            const scanResult = await scanFilePath(notIgnoreFilePath, {
                cwd: testDir,
                ignoreFilePath: ".textlintignore"
            });
            assert.strictEqual(scanResult.status, "ok");
        });
        it("should return 'ignored' if the path is ignored", async () => {
            const ignoreFilePath = path.resolve(testDir, "ignored/test.md");
            const scanResult = await scanFilePath(ignoreFilePath, {
                cwd: testDir,
                ignoreFilePath: ".textlintignore"
            });
            assert.strictEqual(scanResult.status, "ignored");
        });
        it("should return 'ignored' if the path is ignored with absolute ignoreFilePath", async () => {
            const ignoreFilePath = path.resolve(testDir, "ignored/test.md");
            const scanResult = await scanFilePath(ignoreFilePath, {
                cwd: testDir,
                ignoreFilePath: path.resolve(testDir, ".textlintignore")
            });
            assert.strictEqual(scanResult.status, "ignored");
        });
        it("should return 'error' if the file is not found", async () => {
            const ignoreFilePath = path.resolve(testDir, "not_found.md");
            const scanResult = await scanFilePath(ignoreFilePath, {
                cwd: testDir,
                ignoreFilePath: ".textlintignore"
            });
            assert.strictEqual(scanResult.status, "error");
            assert.deepStrictEqual(scanResult.errors, [
                {
                    type: "ScanFilePathNoExistFilePathError",
                    filePath: ignoreFilePath
                }
            ]);
        });
    });
});
