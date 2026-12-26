import * as assert from "node:assert";
import { afterEach, beforeEach, describe, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathsToGlobPatterns, scanFilePath, searchFiles } from "../../src/util/find-util.js";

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

describe("find-util with a temporary directory", () => {
    let tmpDir: string;
    const writeFiles = (files: Record<string, string>) => {
        for (const [filePath, content] of Object.entries(files)) {
            const absolutePath = path.join(tmpDir, filePath);
            fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
            fs.writeFileSync(absolutePath, content);
        }
    };
    const relative = (files: string[]) => files.map((filePath) => path.relative(tmpDir, filePath)).sort();
    beforeEach(() => {
        tmpDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "textlint-find-util-")));
    });
    afterEach(() => {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    });
    it("should leave out .git and node_modules outside cwd", async () => {
        writeFiles({
            "app/a.md": "",
            "shared/guide.md": "",
            "shared/node_modules/dep/README.md": "",
            "shared/.git/c.md": ""
        });
        const appDir = path.join(tmpDir, "app");
        const pattern = `${tmpDir.split(path.sep).join("/")}/*/**/*.md`;
        const result = await searchFiles([pattern], { cwd: appDir });
        assert.ok(result.ok, JSON.stringify(result));
        assert.deepStrictEqual(relative(result.items), [path.join("app", "a.md"), path.join("shared", "guide.md")]);
    });
    it("should find dot files and leave out .git and node_modules", async () => {
        writeFiles({
            "a.md": "",
            ".github/b.md": "",
            ".hidden.md": "",
            ".git/c.md": "",
            "node_modules/pkg/d.md": "",
            "sub/node_modules/pkg/e.md": ""
        });
        const result = await searchFiles(["**/*.md"], { cwd: tmpDir });
        assert.ok(result.ok);
        assert.deepStrictEqual(relative(result.items), [".github/b.md", ".hidden.md", "a.md"].map(path.normalize));
    });
    it("should return the paths of the platform", async () => {
        writeFiles({ "dir/a.md": "" });
        const result = await searchFiles(["dir/**/*.md"], { cwd: tmpDir });
        assert.ok(result.ok);
        assert.deepStrictEqual(result.items, [path.join(tmpDir, "dir", "a.md")]);
    });
    describe("ignoreFilePath", () => {
        it("should read the rules with the meaning of .gitignore", async () => {
            writeFiles({
                ".textlintignore": ["# comment", "docs", "*.draft.md", "!keep.draft.md", "/root-only.md"].join("\n"),
                "a.md": "",
                "docs/b.md": "",
                "sub/docs/c.md": "",
                "sub/x.draft.md": "",
                "sub/keep.draft.md": "",
                "root-only.md": "",
                "sub/root-only.md": ""
            });
            const result = await searchFiles(["**/*.md"], { cwd: tmpDir, ignoreFilePath: ".textlintignore" });
            assert.ok(result.ok);
            assert.deepStrictEqual(
                relative(result.items),
                ["a.md", "sub/keep.draft.md", "sub/root-only.md"].map(path.normalize)
            );
        });
        it("should not read .textlintignore files in subdirectories", async () => {
            writeFiles({
                "custom-ignore": "a.md",
                "a.md": "",
                "sub/.textlintignore": "b.md",
                "sub/b.md": ""
            });
            const result = await searchFiles(["**/*.md"], { cwd: tmpDir, ignoreFilePath: "custom-ignore" });
            assert.ok(result.ok);
            assert.deepStrictEqual(relative(result.items), [path.normalize("sub/b.md")]);
        });
    });
    describe("ignoreFileNames", () => {
        it("should read the ignore files in cwd and its subdirectories", async () => {
            writeFiles({
                ".textlintignore": "ignored.md",
                "ignored.md": "",
                "a.md": "",
                "sub/.textlintignore": ["b.md", "!ignored.md"].join("\n"),
                "sub/b.md": "",
                "sub/c.md": "",
                "sub/ignored.md": "",
                "other/b.md": ""
            });
            const result = await searchFiles(["**/*.md"], { cwd: tmpDir, ignoreFileNames: [".textlintignore"] });
            assert.ok(result.ok);
            assert.deepStrictEqual(
                relative(result.items),
                ["a.md", "other/b.md", "sub/c.md", "sub/ignored.md"].map(path.normalize)
            );
        });
        it("should leave out a file path that an ignore file in its directory ignores", async () => {
            writeFiles({
                "sub/.textlintignore": "b.md",
                "sub/b.md": ""
            });
            const result = await searchFiles([path.join(tmpDir, "sub/b.md")], {
                cwd: tmpDir,
                ignoreFileNames: [".textlintignore"]
            });
            assert.deepStrictEqual(result, { ok: true, items: [] });
            const scanResult = await scanFilePath(path.join(tmpDir, "sub/b.md"), {
                cwd: tmpDir,
                ignoreFileNames: [".textlintignore"]
            });
            assert.strictEqual(scanResult.status, "ignored");
        });
    });
    it.skipIf(process.platform === "win32")("should not follow symbolic links", async () => {
        writeFiles({ "real/a.md": "" });
        fs.symlinkSync("real/a.md", path.join(tmpDir, "link.md"));
        fs.symlinkSync("real", path.join(tmpDir, "link-dir"));
        const result = await searchFiles(["**/*.md"], { cwd: tmpDir });
        assert.ok(result.ok);
        assert.deepStrictEqual(relative(result.items), [path.normalize("real/a.md")]);
        // A symbolic link given by its path is not an error, and it is not in the results
        assert.deepStrictEqual(await searchFiles(["link.md"], { cwd: tmpDir }), { ok: true, items: [] });
    });
    it("should return an error for no pattern", async () => {
        writeFiles({ "a.md": "" });
        const result = await searchFiles([], { cwd: tmpDir });
        assert.deepStrictEqual(result, { ok: false, errors: [{ type: "SearchFilesNoTargetFileError" }] });
    });
    it("should read a pattern that starts with `!(` as a pattern that selects files", async () => {
        writeFiles({ "README.md": "", "changelog.md": "", "docs/guide.md": "" });
        const patterns = pathsToGlobPatterns(["!(README).md"], { cwd: tmpDir, extensions: [".md"] });
        const result = await searchFiles(patterns, { cwd: tmpDir });
        assert.ok(result.ok);
        assert.deepStrictEqual(relative(result.items), ["changelog.md"]);
    });
    it.skipIf(process.platform === "win32")(
        "should not report a symbolic link to a directory as not found",
        async () => {
            writeFiles({ "docs/guide.md": "" });
            fs.symlinkSync("docs", path.join(tmpDir, "manual"));
            const patterns = pathsToGlobPatterns(["manual"], { cwd: tmpDir, extensions: [".md"] });
            assert.deepStrictEqual(patterns, ["manual"]);
            assert.deepStrictEqual(await searchFiles(patterns, { cwd: tmpDir }), { ok: true, items: [] });
        }
    );
    it.skipIf(process.platform === "win32")(
        "should not read a dangling link that starts with `!` as an exclusion",
        async () => {
            writeFiles({ "README.md": "", "drafts/a.md": "" });
            fs.symlinkSync("deleted.md", path.join(tmpDir, "manual.md"));
            const patterns = pathsToGlobPatterns(["!drafts/../manual.md"], { cwd: tmpDir, extensions: [".md"] });
            const result = await searchFiles(patterns, { cwd: tmpDir });
            assert.ok(!result.ok || result.items.length === 0, JSON.stringify(result));
        }
    );
    it("should not normalize a glob pattern as a path", async () => {
        writeFiles({ "README.md": "", "docs/guide.md": "" });
        const patterns = pathsToGlobPatterns(["!(docs)/../**/*.md"], { cwd: tmpDir, extensions: [".md"] });
        assert.deepStrictEqual(patterns, ["./!(docs)/../**/*.md"]);
        // The walker simplifies `!(docs)/..` to the current directory; the pattern is not an exclusion
        const result = await searchFiles(patterns, { cwd: tmpDir });
        assert.ok(result.ok, JSON.stringify(result));
        assert.deepStrictEqual(relative(result.items), ["README.md", path.join("docs", "guide.md")]);
    });
    it("should turn a directory into a pattern with the extensions", async () => {
        writeFiles({ "docs/a.md": "", "docs/b.png": "" });
        const patterns = pathsToGlobPatterns(["docs"], { cwd: tmpDir, extensions: [".md"] });
        const result = await searchFiles(patterns, { cwd: tmpDir });
        assert.ok(result.ok);
        assert.deepStrictEqual(relative(result.items), [path.normalize("docs/a.md")]);
    });
    it("should return an error when no file matches", async () => {
        writeFiles({ "a.md": "" });
        const result = await searchFiles(["**/*.txt"], { cwd: tmpDir });
        assert.deepStrictEqual(result, { ok: false, errors: [{ type: "SearchFilesNoTargetFileError" }] });
    });
});
