/**
 * @fileoverview Tests for options.
 * @author thompson-tomo
 */

import formatter from "../../src/formatters/github";
import { loadFormatter } from "../../src/index";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as assert from "node:assert";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TextlintResult } from "@textlint/types";
import { createTestMessage, createTestResult } from "../test-helper";

describe("formatter:github", function () {
    beforeEach(() => {
        vi.stubEnv("GITHUB_STEP_SUMMARY", undefined);
    });
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it("appends a step summary through the formatter API", async () => {
        const directory = mkdtempSync(join(tmpdir(), "textlint-formatter-github-"));
        try {
            const summaryPath = join(directory, "summary.md");
            writeFileSync(summaryPath, "## Earlier output");
            vi.stubEnv("GITHUB_STEP_SUMMARY", summaryPath);
            const results = [
                createTestResult({
                    filePath: "notes.md",
                    messages: [
                        createTestMessage({ ruleId: "style", severity: 1, message: "Check the wording." }),
                        createTestMessage({ ruleId: "style", severity: 3, message: "Review this note." }),
                        createTestMessage({ ruleId: "", fatal: true, message: "Could not read the document." })
                    ]
                }),
                createTestResult({ filePath: "clean.md", messages: [] })
            ];
            const github = await loadFormatter({ formatterName: "github" });
            const annotations = github.format(results);
            assert.match(annotations, /::warning file=notes\.md/);
            assert.match(annotations, /::notice file=notes\.md/);
            assert.match(annotations, /::error file=notes\.md/);

            expect(readFileSync(summaryPath, "utf8")).toMatchInlineSnapshot(`
              "## Earlier output

              ## textlint results

              - Files checked: **2**
              - Files with problems: **1**

              | File | Error | Warning | Info | Fixable |
              | --- | ---: | ---: | ---: | ---: |
              | notes.md | 1 | 1 | 1 | 0 |
              | **Total** | **1** | **1** | **1** | **0** |

              | Rule | Error | Warning | Info | Fixable |
              | --- | ---: | ---: | ---: | ---: |
              | style | 0 | 1 | 1 | 0 |
              | No rule | 1 | 0 | 0 | 0 |
              "
            `);
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
    });

    describe("step summary", () => {
        const formatSummary = (results: TextlintResult[], env: Record<string, string> = {}) => {
            const directory = mkdtempSync(join(tmpdir(), "textlint-formatter-github-"));
            try {
                const summaryPath = join(directory, "summary.md");
                vi.stubEnv("GITHUB_STEP_SUMMARY", summaryPath);
                Object.entries(env).forEach(([name, value]) => vi.stubEnv(name, value));
                formatter(results);
                return readFileSync(summaryPath, "utf8");
            } finally {
                rmSync(directory, { recursive: true, force: true });
            }
        };
        const error = (ruleId: string, fix?: boolean) =>
            createTestMessage({
                ruleId,
                severity: 2,
                ...(fix ? { fix: { range: [0, 1] as const, text: "" } } : {})
            });

        it("lists the files and the rules with the most problems first", () => {
            const summary = formatSummary([
                createTestResult({ filePath: "one.md", messages: [error("b-rule")] }),
                createTestResult({ filePath: "clean.md", messages: [] }),
                createTestResult({
                    filePath: "docs/two.md",
                    messages: [error("a-rule", true), error("b-rule"), createTestMessage({ ruleId: "b-rule" })]
                })
            ]);
            expect(summary).toMatchInlineSnapshot(`
              "

              ## textlint results

              - Files checked: **3**
              - Files with problems: **2**

              | File | Error | Warning | Info | Fixable |
              | --- | ---: | ---: | ---: | ---: |
              | docs/two.md | 2 | 1 | 0 | 1 |
              | one.md | 1 | 0 | 0 | 0 |
              | **Total** | **3** | **1** | **0** | **1** |

              | Rule | Error | Warning | Info | Fixable |
              | --- | ---: | ---: | ---: | ---: |
              | b-rule | 2 | 1 | 0 | 0 |
              | a-rule | 1 | 0 | 0 | 1 |

              1 problem can be fixed with \`textlint --fix\`.
              "
            `);
        });

        it("writes only the number of files when there are no problems", () => {
            const summary = formatSummary([createTestResult({ filePath: "clean.md", messages: [] })]);
            expect(summary).toMatchInlineSnapshot(`
              "

              ## textlint results

              - Files checked: **1**
              - Files with problems: **0**
              "
            `);
        });

        describe("in a workflow run", () => {
            const createWorkspace = (onTestFinished: (fn: () => void) => void, options: { checkout: boolean }) => {
                const workspace = mkdtempSync(join(tmpdir(), "textlint-formatter-github-workspace-"));
                onTestFinished(() => rmSync(workspace, { recursive: true, force: true }));
                if (options.checkout) {
                    mkdirSync(join(workspace, ".git"));
                }
                return {
                    workspace,
                    env: {
                        GITHUB_WORKSPACE: workspace,
                        GITHUB_SERVER_URL: "https://github.com",
                        GITHUB_REPOSITORY: "textlint/textlint",
                        GITHUB_SHA: "0123abc"
                    }
                };
            };

            it("links a file in the workspace to the commit of the workflow run", ({ onTestFinished }) => {
                const { workspace, env } = createWorkspace(onTestFinished, { checkout: true });
                const summary = formatSummary(
                    [
                        createTestResult({ filePath: join(workspace, "docs", "a b.md"), messages: [error("rule")] }),
                        createTestResult({ filePath: join(workspace, "..draft.md"), messages: [error("rule")] }),
                        createTestResult({ filePath: join(tmpdir(), "outside.md"), messages: [error("rule")] })
                    ],
                    env
                );
                const blob = "https://github.com/textlint/textlint/blob/0123abc";
                assert.ok(summary.includes(`| [docs/a b.md](${blob}/docs/a%20b.md) | 1 |`));
                assert.ok(summary.includes(`| [..draft.md](${blob}/..draft.md) | 1 |`));
                assert.ok(!summary.includes("outside.md]("));
            });

            it("does not link when the repository is not checked out at the root of the workspace", ({
                onTestFinished
            }) => {
                const { workspace, env } = createWorkspace(onTestFinished, { checkout: false });
                const summary = formatSummary(
                    [createTestResult({ filePath: join(workspace, "source", "a.md"), messages: [error("rule")] })],
                    env
                );
                assert.ok(summary.includes("| source/a.md | 1 |"));
            });
        });

        it("lists at most 50 files and counts the rest", () => {
            const results = Array.from({ length: 52 }, (_, index) =>
                createTestResult({ filePath: `file-${String(index).padStart(2, "0")}.md`, messages: [error("rule")] })
            );
            const summary = formatSummary(results);
            assert.ok(summary.includes("- Files with problems: **52**"));
            assert.ok(
                summary.includes("| file-49.md | 1 | 0 | 0 | 0 |\n| and 2 more files | | | | |\n| **Total** | **52** |")
            );
            assert.ok(!summary.includes("file-50.md"));
        });
    });

    describe("when passed no messages", function () {
        const code: TextlintResult[] = [
            createTestResult({
                filePath: "foo.js",
                messages: []
            })
        ];

        it("should return nothing", function () {
            const result = formatter(code);
            assert.equal(result, "");
        });
    });

    describe("when passed a single message", function () {
        const code: TextlintResult[] = [
            createTestResult({
                filePath: "foo.js",
                messages: [
                    createTestMessage({
                        message: "Unexpected foo.",
                        severity: 2,
                        loc: {
                            start: {
                                line: 5,
                                column: 10
                            },
                            end: {
                                line: 5,
                                column: 12
                            }
                        },
                        ruleId: "foo"
                    })
                ]
            })
        ];

        it("should return a string in the github error annotation format", function () {
            const result = formatter(code);
            assert.equal(
                result,
                "::group::foo.js\n" +
                    "::error file=foo.js,line=5,endLine=5,col=10,endColumn=12,title=TextLint [foo]::Unexpected foo. | 5:10\n" +
                    "::endgroup::\n"
            );
        });

        it("should return a string in the github warning annotation format", function () {
            code[0].messages[0].severity = 1;
            const result = formatter(code);
            assert.equal(
                result,
                "::group::foo.js\n" +
                    "::warning file=foo.js,line=5,endLine=5,col=10,endColumn=12,title=TextLint [foo]::Unexpected foo. | 5:10\n" +
                    "::endgroup::\n"
            );
        });

        it("should return a string in the github info annotation format", function () {
            code[0].messages[0].severity = 3;
            const result = formatter(code);
            assert.equal(
                result,
                "::group::foo.js\n" +
                    "::notice file=foo.js,line=5,endLine=5,col=10,endColumn=12,title=TextLint [foo]::Unexpected foo. | 5:10\n" +
                    "::endgroup::\n"
            );
        });
    });

    describe("when passed a fatal error message", function () {
        const code: TextlintResult[] = [
            createTestResult({
                filePath: "foo.js",
                messages: [
                    createTestMessage({
                        fatal: true,
                        message: "Unexpected foo.",
                        loc: {
                            start: {
                                line: 5,
                                column: 10
                            },
                            end: {
                                line: 5,
                                column: 12
                            }
                        },
                        ruleId: "foo"
                    })
                ]
            })
        ];

        it("should return a string in the github error annotation format", function () {
            const result = formatter(code);
            assert.equal(
                result,
                "::group::foo.js\n" +
                    "::error file=foo.js,line=5,endLine=5,col=10,endColumn=12,title=TextLint [foo]::Unexpected foo. | 5:10\n" +
                    "::endgroup::\n"
            );
        });
    });

    describe("when passed multiple messages", function () {
        const code: TextlintResult[] = [
            createTestResult({
                filePath: "foo.js",
                messages: [
                    createTestMessage({
                        message: "Unexpected foo.",
                        severity: 2,
                        loc: {
                            start: {
                                line: 5,
                                column: 10
                            },
                            end: {
                                line: 5,
                                column: 12
                            }
                        },
                        ruleId: "foo"
                    }),
                    createTestMessage({
                        message: "Unexpected bar.",
                        severity: 1,
                        loc: {
                            start: {
                                line: 6,
                                column: 14
                            },
                            end: {
                                line: 6,
                                column: 16
                            }
                        },
                        ruleId: "bar"
                    })
                ]
            })
        ];

        it("should return a string with multiple entries", function () {
            const result = formatter(code);
            assert.equal(
                result,
                "::group::foo.js\n" +
                    "::error file=foo.js,line=5,endLine=5,col=10,endColumn=12,title=TextLint [foo]::Unexpected foo. | 5:10\n" +
                    "::warning file=foo.js,line=6,endLine=6,col=14,endColumn=16,title=TextLint [bar]::Unexpected bar. | 6:14\n" +
                    "::endgroup::\n"
            );
        });
    });

    describe("when passed multiple files with 1 message each", function () {
        const code: TextlintResult[] = [
            createTestResult({
                filePath: "foo.js",
                messages: [
                    createTestMessage({
                        message: "Unexpected foo.",
                        severity: 2,
                        loc: {
                            start: {
                                line: 5,
                                column: 10
                            },
                            end: {
                                line: 5,
                                column: 12
                            }
                        },
                        ruleId: "foo"
                    })
                ]
            }),
            createTestResult({
                filePath: "bar.js",
                messages: [
                    createTestMessage({
                        message: "Unexpected bar.",
                        severity: 1,
                        loc: {
                            start: {
                                line: 6,
                                column: 14
                            },
                            end: {
                                line: 6,
                                column: 16
                            }
                        },
                        ruleId: "bar"
                    })
                ]
            })
        ];

        it("should return a string with multiple entries", function () {
            const result = formatter(code);
            assert.equal(
                result,
                "::group::foo.js\n" +
                    "::error file=foo.js,line=5,endLine=5,col=10,endColumn=12,title=TextLint [foo]::Unexpected foo. | 5:10\n" +
                    "::endgroup::\n" +
                    "::group::bar.js\n" +
                    "::warning file=bar.js,line=6,endLine=6,col=14,endColumn=16,title=TextLint [bar]::Unexpected bar. | 6:14\n" +
                    "::endgroup::\n"
            );
        });
    });

    describe("when passed one file not found message", function () {
        const code: TextlintResult[] = [
            createTestResult({
                filePath: "foo.js",
                messages: [
                    createTestMessage({
                        fatal: true,
                        message: "Couldn't find foo.js."
                    })
                ]
            })
        ];

        it("should return a string without line and column", function () {
            const result = formatter(code);
            assert.equal(
                result,
                "::group::foo.js\n" +
                    "::error file=foo.js,line=1,endLine=1,col=1,endColumn=1,title=TextLint::Couldn't find foo.js. | 1:1\n" +
                    "::endgroup::\n"
            );
        });
    });
    describe("when passed values that contain workflow command characters", function () {
        const forged = "a.txt\n::error file=forged.txt::forged";
        const code: TextlintResult[] = [
            createTestResult({
                filePath: forged,
                messages: [
                    createTestMessage({
                        message: `100% ${forged}\r\nnext`,
                        severity: 2,
                        loc: {
                            start: { line: 1, column: 1 },
                            end: { line: 1, column: 2 }
                        },
                        ruleId: "rule:a,b"
                    })
                ]
            })
        ];

        it("should escape file path, title, and message so that no extra workflow command is emitted", function () {
            const result = formatter(code);
            assert.equal(
                result,
                "::group::a.txt%0A::error file=forged.txt::forged\n" +
                    "::error file=a.txt%0A%3A%3Aerror file=forged.txt%3A%3Aforged,line=1,endLine=1,col=1,endColumn=2," +
                    "title=TextLint [rule%3Aa%2Cb]::100%25 a.txt%0A::error file=forged.txt::forged%0D%0Anext | 1:1\n" +
                    "::endgroup::\n"
            );
            const lines = result.split("\n").filter((line) => line !== "");
            assert.equal(lines.length, 3);
        });
    });
});
