// LICENSE : MIT
"use strict";
import * as assert from "node:assert";
import { afterEach, beforeEach, describe, it } from "vitest";
import { cli } from "../../src/cli.js";
import * as path from "node:path";
import { Logger } from "../../src/util/logger.js";
import * as fs from "node:fs";
import { loadBuiltinPlugins } from "../../src/loader/TextlintrcLoader.js";
import * as os from "node:os";

type RunContext = {
    getLogs(): string[];
    assertMatchLog(pattern: RegExp): unknown;
    assertNotHasLog(): unknown;
    assertHasLog(): unknown;
};
const originLog = Logger.log;
const originWrite = Logger.write;
const runWithMockLog = async (cb: (context: RunContext) => unknown): Promise<unknown> => {
    const originLog = Logger.log;
    const originWrite = Logger.write;
    const messages: string[] = [];
    Logger.log = function mockLog(...message: unknown[]) {
        messages.push(message.join(" "));
    };
    Logger.write = function mockWrite(message: string) {
        messages.push(message);
    };
    const context = {
        getLogs() {
            return messages;
        },
        assertMatchLog(pattern: RegExp) {
            assert.match(messages[0], pattern);
        },
        assertHasLog() {
            assert.ok(messages.length > 0, "should have logs");
        },
        assertNotHasLog() {
            assert.ok(messages.length === 0, "should not have logs");
        }
    };
    try {
        await cb(context);
    } catch (error) {
        console.log("Logs", context.getLogs());
        throw error;
    }
    Logger.log = originLog;
    Logger.write = originWrite;
    return;
};
describe("cli-test", function () {
    beforeEach(function () {
        Logger.log = function mockLog() {
            // mock console API
        };
        Logger.write = function mockWrite() {
            // mock stdout write API
        };
    });
    afterEach(function () {
        Logger.log = originLog;
        Logger.write = originWrite;
    });
    describe("when the formatter is not available", function () {
        // `textlint --fix` and `textlint` have different built-in formatters
        const notFoundFile = path.join(__dirname, "fixtures/not-found.md");
        const runWithMockError = async (command: string) => {
            const originError = Logger.error;
            const errors: string[] = [];
            Logger.error = function mockError(...message: unknown[]) {
                errors.push(message.join(" "));
            };
            try {
                return { status: await cli.execute(command), errors };
            } finally {
                Logger.error = originError;
            }
        };
        // the target file does not exist, so the error of the formatter shows that no file has been processed
        it("should report it before linting files", async function () {
            const ruleDir = path.join(__dirname, "fixtures/rules");
            const { status, errors } = await runWithMockError(
                `--rulesdir ${ruleDir} -f unavailable-formatter ${notFoundFile}`
            );
            assert.strictEqual(status, 1);
            assert.match(errors[0], /Could not find formatter unavailable-formatter/);
        });
        it("should report it before fixing files", async function () {
            const ruleDir = path.join(__dirname, "fixtures/fixer-rules");
            const { status, errors } = await runWithMockError(
                `--rulesdir ${ruleDir} --fix -f unavailable-formatter ${notFoundFile}`
            );
            assert.strictEqual(status, 1);
            assert.match(errors[0], /Could not find formatter unavailable-formatter/);
        });
    });
    describe("when pass linting", function () {
        it("should output checkstyle xml if the results length is 0", function () {
            return runWithMockLog(({ getLogs }) => {
                const targetFile = path.join(__dirname, "fixtures/test.md");
                const ruleModuleName = "textlint-rule-no-todo";
                return cli.execute(`-f checkstyle --rule ${ruleModuleName} ${targetFile}`).then(() => {
                    assert.ok(
                        getLogs().length > 0,
                        "should output unless empty results because checkstyle is always xml"
                    );
                });
            });
        });
    });
    describe("when fail linting", function () {
        it("should return error when text with incorrect quotes is passed as argument", function () {
            return runWithMockLog(async () => {
                const ruleDir = path.join(__dirname, "fixtures/rules");
                const result = await cli.execute(`--rulesdir ${ruleDir} --stdin-filename=test.md`, "text");
                assert.strictEqual(result, 1);
            });
        });
        it("should show the text of stdin with pretty-error formatter", function () {
            return runWithMockLog(async ({ getLogs }) => {
                const ruleDir = path.join(__dirname, "fixtures/rules");
                // the file of --stdin-filename does not exist
                const result = await cli.execute(
                    `--rulesdir ${ruleDir} --format pretty-error --no-color --stdin-filename=not-found.md`,
                    "stdin text"
                );
                assert.strictEqual(result, 1);
                const output = getLogs().join("\n");
                assert.match(output, /not-found\.md:1:1/);
                assert.match(output, /1\. stdin text/);
            });
        });
        it("should return 1 which is lint error code", function () {
            return runWithMockLog(async () => {
                const ruleDir = path.join(__dirname, "fixtures/rules");
                const targetFile = path.join(__dirname, "fixtures/test.md");
                const result = await cli.execute(`--rulesdir ${ruleDir} ${targetFile}`);
                assert.strictEqual(result, 1);
            });
        });
        it("should return an error because No rules found with text", function () {
            return runWithMockLog(async ({ getLogs }) => {
                const result = await cli.execute("--stdin-filename=test.md", "text");
                assert.strictEqual(result, 1);
                assert.match(getLogs()[0], /No rules found/);
            });
        });
        it("should return an error because No rules found with files", function () {
            return runWithMockLog(async ({ getLogs }) => {
                const targetFile = path.join(__dirname, "fixtures/test.md");
                const result = await cli.execute(`${targetFile}`);
                assert.strictEqual(result, 1);
                assert.match(getLogs()[0], /No rules found/);
            });
        });
        it("should report lint warning and error by using stylish reporter", function () {
            return runWithMockLog(async ({ getLogs }) => {
                const targetFile = path.join(__dirname, "fixtures/todo.md");
                const configFile = path.join(__dirname, "fixtures/.textlintrc.json");
                const result = await cli.execute(`${targetFile} -f json --config ${configFile}`);
                assert.strictEqual(result, 0);
                const [message] = getLogs();
                const json = JSON.parse(message);
                assert.deepStrictEqual(json, [
                    {
                        filePath: targetFile,
                        messages: [
                            {
                                column: 3,
                                index: 17,
                                line: 3,
                                loc: {
                                    start: {
                                        column: 3,
                                        line: 3
                                    },
                                    end: {
                                        column: 4,
                                        line: 3
                                    }
                                },
                                range: [17, 18],
                                message: "Found TODO: '- [ ] TODO'",
                                ruleId: "textlint-rule-no-todo",
                                severity: 1,
                                type: "lint"
                            }
                        ]
                    }
                ]);
            });
        });
    });
    describe("When run with --rule", function () {
        it("should lint the file with long name", function () {
            return runWithMockLog(async ({ assertNotHasLog }) => {
                const targetFile = path.join(__dirname, "fixtures/test.md");
                const ruleModuleName = "textlint-rule-no-todo";
                const result = await cli.execute(`${targetFile} --rule ${ruleModuleName}`);
                assert.strictEqual(result, 0);
                assertNotHasLog();
            });
        });
        it("should lint the file with short name", function () {
            return runWithMockLog(async ({ assertNotHasLog }) => {
                const targetFile = path.join(__dirname, "fixtures/test.md");
                const ruleModuleName = "no-todo";
                const result = await cli.execute(`${targetFile} --rule ${ruleModuleName}`);
                assert.strictEqual(result, 0);
                assertNotHasLog();
            });
        });
    });
    describe("When run with --preset", function () {
        it("should lint the file with full name", function () {
            return runWithMockLog(async ({ assertNotHasLog }) => {
                const targetFile = path.join(__dirname, "fixtures/test.md");
                const ruleModuleName = "textlint-rule-preset-jtf-style";
                const result = await cli.execute(`${targetFile} --preset ${ruleModuleName}`);
                assert.strictEqual(result, 0);
                assertNotHasLog();
            });
        });
        it("should lint the file with preset-prefix name", function () {
            return runWithMockLog(async ({ assertNotHasLog }) => {
                const targetFile = path.join(__dirname, "fixtures/test.md");
                const ruleModuleName = "preset-jtf-style";
                const result = await cli.execute(`${targetFile} --preset ${ruleModuleName}`);
                assert.strictEqual(result, 0);
                assertNotHasLog();
            });
        });
        it("should lint the file with without prefix name", function () {
            return runWithMockLog(async ({ assertNotHasLog }) => {
                const targetFile = path.join(__dirname, "fixtures/test.md");
                const ruleModuleName = "jtf-style";
                const result = await cli.execute(`${targetFile} --preset ${ruleModuleName}`);
                assert.strictEqual(result, 0);
                assertNotHasLog();
            });
        });
    });

    describe("When run with --plugin", function () {
        it("should lint the file with full name", function () {
            return runWithMockLog(async ({ assertHasLog }) => {
                const targetFile = path.join(__dirname, "fixtures/todo.html");
                const longName = "textlint-plugin-html";
                const ruleModuleName = "no-todo";
                const result = await cli.execute(`${targetFile} --plugin ${longName} --rule ${ruleModuleName}`);
                assert.strictEqual(result, 1);
                assertHasLog();
            });
        });
        it("should lint the file with without-prefix name", function () {
            return runWithMockLog(async ({ assertHasLog }) => {
                const targetFile = path.join(__dirname, "fixtures/todo.html");
                const longName = "html";
                const ruleModuleName = "no-todo";
                const result = await cli.execute(`${targetFile} --plugin ${longName} --rule ${ruleModuleName}`);
                assert.strictEqual(result, 1);
                assertHasLog();
            });
        });
        it("should lint and correct error", function () {
            return runWithMockLog(async ({ getLogs }) => {
                const targetFile = path.join(__dirname, "fixtures/todo.html");
                const longName = "textlint-plugin-html";
                const ruleModuleName = "no-todo";
                const result = await cli.execute(
                    `${targetFile} --plugin ${longName} --rule ${ruleModuleName} --format json`
                );
                assert.strictEqual(result, 1);
                const [message] = getLogs();
                const json = JSON.parse(message);
                assert.deepStrictEqual(json, [
                    {
                        filePath: targetFile,
                        messages: [
                            {
                                column: 4,
                                index: 110,
                                line: 8,
                                loc: {
                                    end: {
                                        column: 5,
                                        line: 8
                                    },
                                    start: {
                                        column: 4,
                                        line: 8
                                    }
                                },
                                message: "Found TODO: 'TODO: THIS IS TODO'",
                                range: [110, 111],
                                ruleId: "no-todo",
                                severity: 2,
                                type: "lint"
                            }
                        ]
                    }
                ]);
            });
        });
        it("when has not error, status should be 0", function () {
            return runWithMockLog(async ({ assertNotHasLog }) => {
                const targetFile = path.join(__dirname, "fixtures/pass.html");
                const shortName = "html";
                const ruleModuleName = "no-todo";
                const result = await cli.execute(`${targetFile} --plugin ${shortName} --rule ${ruleModuleName}`);
                assert.strictEqual(result, 0);
                assertNotHasLog();
            });
        });
    });
    describe("--fix", function () {
        describe("when no rules found", function () {
            it("show suggestion message from FAQ", function () {
                return runWithMockLog(async ({ assertMatchLog }) => {
                    const targetFile = path.join(__dirname, "fixtures/test.md");
                    const result = await cli.execute(`${targetFile} --fix`);
                    assert.strictEqual(result, 1);
                    assertMatchLog(/No rules found/);
                });
            });
        });
        describe("when has rule, but no fix", function () {
            it("should execute fixer", function () {
                return runWithMockLog(async ({ assertNotHasLog }) => {
                    const ruleDir = path.join(__dirname, "fixtures/fixer-rules");
                    const targetFile = path.join(__dirname, "fixtures/test.md");
                    const result = await cli.execute(`--rulesdir ${ruleDir} --fix ${targetFile}`);
                    assert.strictEqual(result, 0);
                    assertNotHasLog();
                });
            });
        });
        describe("when has rule and fix it", function () {
            const targetFilePath = path.join(os.tmpdir(), "fix-input-copy-file.md");
            beforeEach(async () => {
                try {
                    await fs.promises.unlink(targetFilePath);
                } catch {
                    /* ignore */
                }
            });
            it("should modify the file", async function () {
                const ruleDir = path.join(__dirname, "fixtures/fixer-rules");
                const inputFilePath = path.join(__dirname, "fixtures/fixer-rules/input.md");
                const expectedFilePath = path.join(__dirname, "fixtures/fixer-rules/output.md");
                await fs.promises.copyFile(inputFilePath, targetFilePath);
                const result = await cli.execute(`--rulesdir ${ruleDir} --fix ${targetFilePath}`);
                assert.strictEqual(result, 0);
                const resultContent = await fs.promises.readFile(targetFilePath, "utf-8");
                const expectedContent = await fs.promises.readFile(expectedFilePath, "utf-8");
                assert.strictEqual(resultContent, expectedContent);
            });
            it("should keep a single BOM when the file has one", async function () {
                const ruleDir = path.join(__dirname, "fixtures/fixer-rules");
                await fs.promises.writeFile(targetFilePath, "\uFEFFThis is fix<REMOVE_MARK>");
                const result = await cli.execute(`--rulesdir ${ruleDir} --fix ${targetFilePath}`);
                assert.strictEqual(result, 0);
                assert.strictEqual(await fs.promises.readFile(targetFilePath, "utf-8"), "\uFEFFThis is fixed.");
            });
            it("should not write the file when nothing is fixed", async function () {
                const ruleDir = path.join(__dirname, "fixtures/fixer-rules");
                // these bytes are not valid as UTF-8, so writing the text back would change them
                const content = Buffer.from([0x61, 0xff, 0xfe, 0x2e, 0x0a]);
                await fs.promises.writeFile(targetFilePath, content);
                const result = await cli.execute(`--rulesdir ${ruleDir} --fix ${targetFilePath}`);
                assert.strictEqual(result, 0);
                assert.deepStrictEqual(await fs.promises.readFile(targetFilePath), content);
            });
            it("should not modify the file when --dry-run", async function () {
                const ruleDir = path.join(__dirname, "fixtures/fixer-rules");
                const inputFilePath = path.join(__dirname, "fixtures/fixer-rules/input.md");
                await fs.promises.copyFile(inputFilePath, targetFilePath);
                const result = await cli.execute(`--rulesdir ${ruleDir} --fix ${targetFilePath} --dry-run`);
                assert.strictEqual(result, 0);
                const inputContent = await fs.promises.readFile(inputFilePath, "utf-8");
                const resultContent = await fs.promises.readFile(targetFilePath, "utf-8");
                assert.strictEqual(resultContent, inputContent);
            });
            it("should not modify the file when --dry-run and output result contents when --stdin is given", async () => {
                return runWithMockLog(async ({ getLogs }) => {
                    const ruleDir = path.join(__dirname, "fixtures/fixer-rules");
                    const result = await cli.execute(
                        `--rulesdir ${ruleDir} --fix --dry-run --stdin --stdin-filename test.md --format fixed-result`,
                        "This is fix<REMOVE_MARK>"
                    );
                    assert.strictEqual(getLogs()[0], `This is fixed.`);
                    assert.strictEqual(result, 0);
                });
            });
            it("should show the diff of the text of stdin with diff formatter", async () => {
                return runWithMockLog(async ({ getLogs }) => {
                    const ruleDir = path.join(__dirname, "fixtures/fixer-rules");
                    // the file of --stdin-filename does not exist
                    const result = await cli.execute(
                        `--rulesdir ${ruleDir} --fix --dry-run --stdin --stdin-filename not-found.md --format diff --no-color`,
                        "This is fix<REMOVE_MARK>"
                    );
                    assert.strictEqual(result, 0);
                    const output = getLogs().join("\n");
                    assert.match(output, /- This is fix<REMOVE_MARK>/);
                    assert.match(output, /\+ This is fixed\./);
                });
            });
            it("should not output the help message when the text of stdin is empty", async () => {
                return runWithMockLog(async ({ getLogs }) => {
                    const ruleDir = path.join(__dirname, "fixtures/fixer-rules");
                    const result = await cli.execute(
                        `--rulesdir ${ruleDir} --fix --stdin --stdin-filename test.md --format fixed-result`,
                        ""
                    );
                    assert.strictEqual(result, 0);
                    assert.strictEqual(getLogs().join(""), "");
                });
            });
            it("should not write the file of --stdin-filename when --stdin is given", async () => {
                return runWithMockLog(async ({ getLogs }) => {
                    const ruleDir = path.join(__dirname, "fixtures/fixer-rules");
                    await fs.promises.writeFile(targetFilePath, "text on the disk");
                    const result = await cli.execute(
                        `--rulesdir ${ruleDir} --fix --stdin --stdin-filename ${targetFilePath} --format fixed-result`,
                        "This is fix<REMOVE_MARK>"
                    );
                    assert.strictEqual(result, 0);
                    assert.strictEqual(getLogs()[0], "This is fixed.");
                    assert.strictEqual(await fs.promises.readFile(targetFilePath, "utf-8"), "text on the disk");
                });
            });
            it("should not create the file of --stdin-filename when --stdin is given", async () => {
                return runWithMockLog(async ({ getLogs }) => {
                    const ruleDir = path.join(__dirname, "fixtures/fixer-rules");
                    const result = await cli.execute(
                        `--rulesdir ${ruleDir} --fix --stdin --stdin-filename ${targetFilePath} --format fixed-result`,
                        "This is fix<REMOVE_MARK>"
                    );
                    assert.strictEqual(result, 0);
                    assert.strictEqual(getLogs()[0], "This is fixed.");
                    assert.strictEqual(fs.existsSync(targetFilePath), false);
                });
            });
            // Regression test for #2043
            it("should output fixed-result to stdout without appending an extra newline", async () => {
                const originWrite = Logger.write;
                const chunks: string[] = [];
                Logger.write = function mockWrite(message: string) {
                    chunks.push(message);
                };
                try {
                    const ruleDir = path.join(__dirname, "fixtures/fixer-rules");
                    const input = "This is fix<REMOVE_MARK>";
                    const result = await cli.execute(
                        `--rulesdir ${ruleDir} --fix --dry-run --stdin --stdin-filename test.md --format fixed-result`,
                        input
                    );
                    assert.strictEqual(result, 0);
                    // The combined stdout output must equal the formatter output exactly
                    // (no trailing newline added by console.log). See #2043.
                    assert.strictEqual(chunks.join(""), "This is fixed.");
                } finally {
                    Logger.write = originWrite;
                }
            });
        });
    });

    describe("When run with --quiet", function () {
        it("shows only errors, not warnings. as a result, it will be no error", function () {
            return runWithMockLog(async ({ assertNotHasLog }) => {
                const targetFile = path.join(__dirname, "fixtures/todo.html");
                const configFile = path.join(__dirname, "fixtures/quite.textlintrc.json");
                const result = await cli.execute(`${targetFile} -c ${configFile} --quiet ${targetFile}`);
                assert.strictEqual(result, 0);
                assertNotHasLog();
            });
        });
    });
    it("should show suggestion message from FAQ when no rules found", function () {
        return runWithMockLog(async ({ assertMatchLog }) => {
            const targetFile = path.join(__dirname, "fixtures/test.md");
            const result = await cli.execute(`${targetFile}`);
            assert.strictEqual(result, 1);
            assertMatchLog(/No rules found/);
        });
    });
    describe("--cache", function () {
        const cacheLocation = path.join(__dirname, ".textlintcache");
        afterEach(() => {
            try {
                fs.unlinkSync(cacheLocation);
            } catch {
                // nope
            }
        });
        it("should cache the result and create .textlintcache", function () {
            return runWithMockLog(async () => {
                const targetFile = path.join(__dirname, "fixtures/test.md");
                const ruleModuleName = "textlint-rule-no-todo";
                const result = await cli.execute(
                    `--cache --cache-location "${cacheLocation}" --rule "${ruleModuleName}" ${targetFile}`
                );
                assert.strictEqual(fs.existsSync(cacheLocation), true);
                assert.strictEqual(result, 0);
            });
        });
        it("if invalid .textlitcache exists, it should not throw", function () {
            return runWithMockLog(async () => {
                // write old cache
                fs.writeFileSync(
                    cacheLocation,
                    JSON.stringify([
                        {
                            "/path/to/file.md": "1"
                        }
                    ]),
                    "utf-8"
                );
                // then, run textlint
                const targetFile = path.join(__dirname, "fixtures/test.md");
                const ruleModuleName = "textlint-rule-no-todo";
                const result = await cli.execute(
                    `--cache --cache-location "${cacheLocation}" --rule "${ruleModuleName}" ${targetFile}`
                );
                assert.strictEqual(fs.existsSync(cacheLocation), true);
                // work fine
                assert.strictEqual(result, 0);
            });
        });
        it("should report the warnings that a run with --quiet did not show", function () {
            return runWithMockLog(async ({ getLogs }) => {
                const targetFile = path.join(__dirname, "fixtures/todo.html");
                const configFile = path.join(__dirname, "fixtures/quite.textlintrc.json");
                const args = `--cache --cache-location "${cacheLocation}" -c ${configFile} ${targetFile}`;
                await cli.execute(`--quiet ${args}`);
                assert.strictEqual(getLogs().length, 0);
                await cli.execute(args);
                assert.match(getLogs().join("\n"), /warning/);
            });
        });
        describe("with --fix", function () {
            const ruleDir = path.join(__dirname, "fixtures/fixer-rules");
            let dir: string;
            beforeEach(() => {
                dir = fs.mkdtempSync(path.join(os.tmpdir(), "textlint-fix-cache-"));
            });
            afterEach(() => {
                fs.rmSync(dir, { recursive: true, force: true });
            });
            for (const strategy of ["metadata", "content"]) {
                it(`should fix a changed file when another file is not changed (${strategy})`, function () {
                    return runWithMockLog(async () => {
                        const cleanFile = path.join(dir, "clean.md");
                        const changedFile = path.join(dir, "changed.md");
                        fs.writeFileSync(cleanFile, "clean.");
                        fs.writeFileSync(changedFile, "clean.");
                        const cache = `--cache --cache-location ${path.join(
                            dir,
                            "cache"
                        )} --cache-strategy ${strategy}`;
                        const args = `${cache} --rulesdir ${ruleDir} ${cleanFile} ${changedFile}`;
                        assert.strictEqual(await cli.execute(args), 0);
                        assert.strictEqual(await cli.execute(`--fix ${args}`), 0);
                        fs.writeFileSync(changedFile, "This is fix<REMOVE_MARK>");
                        assert.strictEqual(await cli.execute(`--fix ${args}`), 0);
                        assert.strictEqual(fs.readFileSync(changedFile, "utf-8"), "This is fixed.");
                        assert.strictEqual(fs.readFileSync(cleanFile, "utf-8"), "clean.");
                    });
                });
                it(`should report the messages of a rule that only lints after --fix (${strategy})`, function () {
                    return runWithMockLog(async () => {
                        const file = path.join(dir, "todo.md");
                        fs.writeFileSync(file, "TODO: this is todo");
                        const cache = `--cache --cache-location ${path.join(
                            dir,
                            "cache"
                        )} --cache-strategy ${strategy}`;
                        const args = `${cache} --rule textlint-rule-no-todo ${file}`;
                        assert.strictEqual(await cli.execute(`--fix ${args}`), 0);
                        assert.strictEqual(await cli.execute(args), 1);
                    });
                });
            }
        });
        describe("--cache-strategy", function () {
            const ruleModuleName = "textlint-rule-no-todo";
            // passing content for textlint-rule-no-todo; "todo:\n" is the same
            // byte length but triggers the rule
            const tmpFilePath = path.join(os.tmpdir(), "cache-strategy-test.md");
            beforeEach(() => {
                fs.copyFileSync(path.join(__dirname, "fixtures/test.md"), tmpFilePath);
            });
            afterEach(() => {
                try {
                    fs.unlinkSync(tmpFilePath);
                } catch {
                    // nope
                }
            });
            it("should re-lint when content is changed but mtime/size are preserved with 'content' strategy", async function () {
                const args = `--cache --cache-location "${cacheLocation}" --cache-strategy content --rule "${ruleModuleName}" ${tmpFilePath}`;
                const first = await cli.execute(args);
                assert.strictEqual(first, 0);
                const stat = fs.statSync(tmpFilePath);
                fs.writeFileSync(tmpFilePath, "todo:\n", "utf-8");
                fs.utimesSync(tmpFilePath, stat.atime, stat.mtime);
                const second = await cli.execute(args);
                assert.strictEqual(second, 1);
            });
            it("should not re-lint when only content is changed but mtime/size are preserved with 'metadata' strategy", async function () {
                const args = `--cache --cache-location "${cacheLocation}" --cache-strategy metadata --rule "${ruleModuleName}" ${tmpFilePath}`;
                const first = await cli.execute(args);
                assert.strictEqual(first, 0);
                const stat = fs.statSync(tmpFilePath);
                fs.writeFileSync(tmpFilePath, "todo:\n", "utf-8");
                fs.utimesSync(tmpFilePath, stat.atime, stat.mtime);
                const second = await cli.execute(args);
                assert.strictEqual(second, 0);
            });
            it("should use 'metadata' strategy by default", async function () {
                const args = `--cache --cache-location "${cacheLocation}" --rule "${ruleModuleName}" ${tmpFilePath}`;
                const first = await cli.execute(args);
                assert.strictEqual(first, 0);
                const stat = fs.statSync(tmpFilePath);
                fs.writeFileSync(tmpFilePath, "todo:\n", "utf-8");
                fs.utimesSync(tmpFilePath, stat.atime, stat.mtime);
                const second = await cli.execute(args);
                assert.strictEqual(second, 0);
            });
        });
    });
    describe("--print-config", function () {
        it("should print current descriptor.toJSON()", function () {
            return runWithMockLog(async ({ getLogs }) => {
                const result = await cli.execute(`--print-config`);
                assert.strictEqual(result, 0);
                const expected = await loadBuiltinPlugins();
                assert.strictEqual(getLogs()[0], JSON.stringify(expected.toJSON(), null, 4));
            });
        });
        it("should print current descriptor.toJSON() with .textlintrc", function () {
            return runWithMockLog(async ({ getLogs }) => {
                const configFile = path.join(__dirname, "fixtures/.textlintrc.json");
                const result = await cli.execute(`--print-config --config ${configFile}`);
                assert.strictEqual(result, 0);
                const expected = await loadBuiltinPlugins();
                assert.strictEqual(
                    getLogs()[0],
                    JSON.stringify(
                        {
                            ...expected.toJSON(),
                            rule: [
                                {
                                    id: "textlint-rule-no-todo",
                                    options: {
                                        severity: "warning"
                                    }
                                }
                            ],
                            configBaseDir: path.dirname(configFile)
                        },
                        null,
                        4
                    )
                );
            });
        });
        it("should print current descriptor.toJSON() when add a --rule", function () {
            return runWithMockLog(async ({ getLogs }) => {
                const ruleModuleName = "textlint-rule-no-todo";
                const result = await cli.execute(`--print-config --rule ${ruleModuleName}`);
                assert.strictEqual(result, 0);
                const expected = await loadBuiltinPlugins();
                assert.strictEqual(
                    getLogs()[0],
                    JSON.stringify(
                        {
                            ...expected.toJSON(),
                            rule: [
                                {
                                    id: "no-todo",
                                    options: {}
                                }
                            ]
                        },
                        null,
                        4
                    )
                );
            });
        });
    });
    describe("--ignore-path /path/to/.textlintignore", function () {
        it("should ignore todo.md with glob", async function () {
            const fixtureDir = path.posix.join(__dirname, "fixtures");
            const ruleModuleName = "textlint-rule-no-todo";
            const ignoreFile = path.join(__dirname, "fixtures/all-md.textlintignore");
            const result = await cli.execute(
                `--rule "${ruleModuleName}" "${fixtureDir}/**/*.md" --ignore-path ${ignoreFile}"`
            );
            assert.strictEqual(result, 0);
        });
        it("should ignore todo.md with file path", async function () {
            const ruleModuleName = "textlint-rule-no-todo";
            const ignoreFile = path.join(__dirname, "fixtures/all-md.textlintignore");
            const targetFilePath = path.join(__dirname, "fixtures/todo.md");
            const result = await cli.execute(
                `--rule "${ruleModuleName}" "${targetFilePath}" --ignore-path ${ignoreFile}"`
            );
            // Fixed by https://github.com/textlint/textlint/issues/1412
            // Now ignore files work correctly with absolute file paths
            assert.strictEqual(result, 0);
        });
        it("should handle error when ignore file does not exist", async function () {
            return runWithMockLog(async ({ assertHasLog }) => {
                const ruleModuleName = "textlint-rule-no-todo";
                const nonExistentIgnoreFile = path.join(__dirname, "fixtures/nonexistent.textlintignore");
                const targetFilePath = path.join(__dirname, "fixtures/todo.md");
                const result = await cli.execute(
                    `--rule "${ruleModuleName}" "${targetFilePath}" --ignore-path ${nonExistentIgnoreFile}"`
                );
                // Should still work (use default behavior) when ignore file doesn't exist
                assert.strictEqual(result, 1); // todo.md should have linting errors without ignore
                assertHasLog();
            });
        });
        it("should handle invalid file patterns gracefully", async function () {
            return runWithMockLog(async () => {
                const ruleModuleName = "textlint-rule-no-todo";
                const ignoreFile = path.join(__dirname, "fixtures/all-md.textlintignore");
                const invalidPattern = "/nonexistent/directory/**/*.md";
                const result = await cli.execute(
                    `--rule "${ruleModuleName}" "${invalidPattern}" --ignore-path ${ignoreFile}"`
                );
                // Should exit with error code 2 when no files found (file search error)
                assert.strictEqual(result, 2);
            });
        });
    });
    describe("--output-file with an empty result", function () {
        let tmpDir: string;
        let targetFile: string;
        beforeEach(() => {
            tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "textlint-empty-output-"));
            targetFile = path.join(tmpDir, "target.md");
            fs.writeFileSync(targetFile, "No problem.");
        });
        afterEach(() => {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        });
        it("should create an empty file when the file does not exist", async () => {
            const outputFile = path.join(tmpDir, "reports/new.txt");
            const exitStatus = await cli.execute(`--rule no-todo --output-file ${outputFile} ${targetFile}`);
            assert.strictEqual(exitStatus, 0);
            assert.strictEqual(fs.readFileSync(outputFile, "utf-8"), "");
        });
        it("should replace the result of an earlier run", async () => {
            const outputFile = path.join(tmpDir, "report.txt");
            fs.writeFileSync(outputFile, "old problems");
            const exitStatus = await cli.execute(`--rule no-todo --output-file ${outputFile} ${targetFile}`);
            assert.strictEqual(exitStatus, 0);
            assert.strictEqual(fs.readFileSync(outputFile, "utf-8"), "");
        });
        it("should replace the result of an earlier run with --fix", async () => {
            const outputFile = path.join(tmpDir, "fixed.md");
            fs.writeFileSync(outputFile, "old text");
            fs.writeFileSync(targetFile, "");
            const exitStatus = await cli.execute(
                `--rule no-todo --fix --format fixed-result --output-file ${outputFile} ${targetFile}`
            );
            assert.strictEqual(exitStatus, 0);
            assert.strictEqual(fs.readFileSync(outputFile, "utf-8"), "");
        });
        it("should report an error when the path is a directory", async () => {
            const originalError = Logger.error;
            const errors: unknown[][] = [];
            Logger.error = (...message: unknown[]) => {
                errors.push(message);
            };
            try {
                const exitStatus = await cli.execute(`--rule no-todo --output-file ${tmpDir} ${targetFile}`);
                assert.strictEqual(exitStatus, 2);
                assert.match(String(errors[0][0]), /it is a directory/);
            } finally {
                Logger.error = originalError;
            }
        });
        it("should write nothing to the standard output without --output-file", () => {
            return runWithMockLog(async ({ assertNotHasLog }) => {
                const exitStatus = await cli.execute(`--rule no-todo ${targetFile}`);
                assert.strictEqual(exitStatus, 0);
                assertNotHasLog();
            });
        });
    });
    describe("--outputFile /path/to/output.txt", function () {
        const tmpFilePath = path.join(os.tmpdir(), "textlint.output.txt");
        beforeEach(() => {
            try {
                fs.unlinkSync(tmpFilePath);
            } catch {
                /*nope*/
            }
        });
        it("should output lint result as file and exit 0", async function () {
            const fixtureDir = path.posix.join(__dirname, "fixtures");
            const ruleModuleName = "textlint-rule-no-todo";
            const result = await cli.execute(
                `--rule "${ruleModuleName}" "${fixtureDir}/**/*.md" --output-file ${tmpFilePath}`
            );
            assert.strictEqual(result, 0);
            const outputFileContent = await fs.promises.readFile(tmpFilePath, "utf-8");
            /**
             * /textlint/textlint/packages/textlint/test/cli/fixtures/todo.md
             *   3:3  error  Found TODO: '- [ ] TODO'  no-todo
             *
             * ✖ 1 problem (1 error, 0 warnings)
             */
            assert.match(outputFileContent, /Found TODO/);
        });
    });
    describe("--no-textlint", function () {
        it("should not load textlintrc, but load built-in plugins", function () {
            return runWithMockLog(async ({ getLogs }) => {
                const result = await cli.execute(`--no-textlintrc --print-config`);
                assert.strictEqual(result, 0);
                const expected = await loadBuiltinPlugins();
                assert.strictEqual(getLogs()[0], JSON.stringify(expected.toJSON(), null, 4));
            });
        });
    });
    describe("--mcp", function () {
        it("should have --mcp option", async function () {
            const result = await cli.execute("--mcp");
            assert.strictEqual(result, 0);
        });
    });
    describe("--version", function () {
        it("should output current textlint version", function () {
            const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "../../package.json"), "utf-8"));
            return runWithMockLog(async ({ getLogs }) => {
                const result = await cli.execute("--version");
                assert.strictEqual(result, 0);
                assert.strictEqual(getLogs()[0], `v${pkg.version}`);
            });
        });
    });
    describe("--help", function () {
        it("should output expected help message", function () {
            return runWithMockLog(async ({ assertHasLog }) => {
                const result = await cli.execute("--help");
                assert.strictEqual(result, 0);
                assertHasLog();
            });
        });
    });
});
