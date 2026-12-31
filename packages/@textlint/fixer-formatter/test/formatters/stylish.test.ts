"use strict";
import stylish from "../../src/formatters/stylish.js";
import { afterEach, describe, it, expect, vi } from "vitest";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const formatter = (code: any, color = false) => {
    return stylish(code, { color });
};

describe("formatter:stylish", function () {
    describe("when passed no messages", function () {
        const code = [{ filePath: "foo.js", applyingMessages: [], remainingMessages: [] }];
        it("should not return message", function () {
            const result = formatter(code);
            expect(result).toMatchInlineSnapshot(`""`);
        });
    });

    describe("when passed a single message", function () {
        const code = [
            {
                filePath: "foo.js",
                applyingMessages: [{ message: "Unexpected foo.", severity: 2, line: 5, column: 10, ruleId: "foo" }],
                remainingMessages: []
            }
        ];

        it("should return a string in the correct format for errors", function () {
            const result = formatter(code);
            expect(result).toMatchInlineSnapshot(`
              "
              foo.js
                5:10  ✔   Unexpected foo  foo

              ✔ Fixed 1 problem
              "
            `);
        });
    });

    describe("when passed a single info message", function () {
        const code = [
            {
                filePath: "foo.js",
                applyingMessages: [{ message: "Unexpected foo.", severity: 3, line: 5, column: 10, ruleId: "foo" }],
                remainingMessages: []
            }
        ];

        it("should return a string in the correct format for info", function () {
            const result = formatter(code);
            expect(result).toMatchInlineSnapshot(`
              "
              foo.js
                5:10  ✔   Unexpected foo  foo

              ✔ Fixed 1 problem
              "
            `);
        });
    });

    describe("when passed multiple messages", function () {
        const code = [
            {
                filePath: "foo.js",
                applyingMessages: [
                    { message: "Unexpected foo.", severity: 2, line: 5, column: 10, ruleId: "foo" },
                    { message: "Unexpected bar.", severity: 1, line: 6, column: 11, ruleId: "bar" }
                ],
                remainingMessages: []
            }
        ];

        it("should return a string with multiple entries", function () {
            const result = formatter(code);
            expect(result).toMatchInlineSnapshot(`
              "
              foo.js
                5:10  ✔   Unexpected foo  foo
                6:11  ✔   Unexpected bar  bar

              ✔ Fixed 2 problems
              "
            `);
        });
    });

    describe("when passed multiple files with 1 message each", function () {
        const code = [
            {
                filePath: "foo.js",
                applyingMessages: [{ message: "Unexpected foo.", severity: 2, line: 5, column: 10, ruleId: "foo" }],
                remainingMessages: []
            },
            {
                filePath: "bar.js",
                applyingMessages: [{ message: "Unexpected bar.", severity: 1, line: 6, column: 11, ruleId: "bar" }],
                remainingMessages: []
            }
        ];

        it("should return a string with multiple entries", function () {
            const result = formatter(code);
            expect(result).toMatchInlineSnapshot(`
              "
              foo.js
                5:10  ✔   Unexpected foo  foo

              bar.js
                6:11  ✔   Unexpected bar  bar

              ✔ Fixed 2 problems
              "
            `);
        });
    });

    describe("when passed remainingMessages", function () {
        const code = [
            {
                filePath: "foo.js",
                applyingMessages: [
                    { message: "Unexpected foo.", severity: 2, line: 5, column: 10, ruleId: "foo" },
                    { message: "Unexpected bar.", severity: 1, line: 6, column: 11, ruleId: "bar" }
                ],
                remainingMessages: [
                    { fatal: true, message: "Couldn't find foo.js." },
                    { fatal: true, message: "Couldn't find foo.js." }
                ]
            }
        ];

        it("should show remaining count", function () {
            const result = formatter(code);
            expect(result).toMatchInlineSnapshot(`
              "
              foo.js
                5:10  ✔   Unexpected foo  foo
                6:11  ✔   Unexpected bar  bar

              ✔ Fixed 2 problems
              ✖ Remaining 2 errors, 0 warnings, 0 infos
              "
            `);
        });
    });
    describe("when passed one remainingMessages", function () {
        const code = [
            {
                filePath: "foo.js",
                applyingMessages: [
                    { message: "Unexpected foo.", severity: 2, line: 5, column: 10, ruleId: "foo" },
                    { message: "Unexpected bar.", severity: 1, line: 6, column: 11, ruleId: "bar" }
                ],
                remainingMessages: [{ fatal: true, message: "Couldn't find foo.js." }]
            }
        ];

        it("should show remaining count", function () {
            const result = formatter(code);
            expect(result).toMatchInlineSnapshot(`
              "
              foo.js
                5:10  ✔   Unexpected foo  foo
                6:11  ✔   Unexpected bar  bar

              ✔ Fixed 2 problems
              ✖ Remaining 1 error, 0 warnings, 0 infos
              "
            `);
        });
    });

    describe("colors", function () {
        // Show the escape characters in the snapshots
        const showEscapes = (output: string) => output.split("\u001b").join("<ESC>");
        const code = [
            {
                filePath: "foo.js",
                applyingMessages: [
                    { message: "Unexpected foo.", severity: 2, line: 5, column: 10, ruleId: "foo" },
                    { message: "Unexpected bar.", severity: 1, line: 16, column: 1, ruleId: "bar" }
                ],
                remainingMessages: [{ message: "Unexpected baz.", severity: 1, line: 7, column: 1, ruleId: "baz" }]
            }
        ];
        // A close code followed by more text is rewritten by `styleText`
        const codeWithEscapes = [
            {
                filePath: "foo.js",
                applyingMessages: [
                    {
                        message: "Unexpected \u001b[31mfoo\u001b[39m-bar.",
                        severity: 2,
                        line: 5,
                        column: 10,
                        ruleId: "\u001b[31mfoo\u001b[39m-bar"
                    }
                ],
                remainingMessages: []
            }
        ];

        afterEach(function () {
            vi.unstubAllEnvs();
        });

        it("should color the output when the output supports colors", function () {
            vi.stubEnv("FORCE_COLOR", "1");
            const result = formatter(code, true);
            expect(showEscapes(result)).toMatchInlineSnapshot(`
              "
              <ESC>[4mfoo.js<ESC>[24m
                 <ESC>[90m5:10<ESC>[39m  <ESC>[32m<ESC>[1m✔ <ESC>[22m<ESC>[39m  Unexpected foo  <ESC>[90mfoo<ESC>[39m
                <ESC>[90m16:1<ESC>[39m   <ESC>[32m<ESC>[1m✔ <ESC>[22m<ESC>[39m  Unexpected bar  <ESC>[90mbar<ESC>[39m

              <ESC>[32m<ESC>[1m✔ Fixed 2 problems
              <ESC>[22m<ESC>[39m<ESC>[33m<ESC>[1m✖ Remaining 0 errors, 1 warning, 0 infos
              <ESC>[22m<ESC>[39m"
            `);
        });

        it("should keep escape sequences in a rule id and a message", function () {
            vi.stubEnv("FORCE_COLOR", "1");
            const result = formatter(codeWithEscapes, true);
            expect(showEscapes(result)).toMatchInlineSnapshot(`
              "
              <ESC>[4mfoo.js<ESC>[24m
                <ESC>[90m5:10<ESC>[39m  <ESC>[32m<ESC>[1m✔ <ESC>[22m<ESC>[39m  Unexpected <ESC>[31mfoo<ESC>[39m-bar  <ESC>[90m<ESC>[31mfoo<ESC>[90m-bar<ESC>[39m

              <ESC>[32m<ESC>[1m✔ Fixed 1 problem
              <ESC>[22m<ESC>[39m"
            `);
        });

        it("should remove the colors when color is false", function () {
            vi.stubEnv("FORCE_COLOR", "1");
            const result = formatter(codeWithEscapes, false);
            expect(showEscapes(result)).toMatchInlineSnapshot(`
              "
              foo.js
                5:10  ✔   Unexpected foo-bar  foo-bar

              ✔ Fixed 1 problem
              "
            `);
        });

        it("should not color the output when the output does not support colors", function () {
            vi.stubEnv("FORCE_COLOR", "0");
            const result = formatter(code, true);
            expect(showEscapes(result)).toMatchInlineSnapshot(`
              "
              foo.js
                 5:10  ✔   Unexpected foo  foo
                16:1   ✔   Unexpected bar  bar

              ✔ Fixed 2 problems
              ✖ Remaining 0 errors, 1 warning, 0 infos
              "
            `);
        });
    });
});
