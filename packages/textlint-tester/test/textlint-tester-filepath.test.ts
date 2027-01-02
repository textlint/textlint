import * as assert from "assert";
import * as path from "path";
import type { TextlintFixableRuleModule, TextlintRuleReporter } from "@textlint/types";
import TextLintTester from "../src/index";

const docsOnlyReporter: TextlintRuleReporter = (context) => {
    const { Syntax, RuleError, report, getFilePath, fixer } = context;
    return {
        [Syntax.Document](node) {
            const filePath = getFilePath();
            if (filePath === undefined) {
                report(node, new RuleError("File path is undefined"));
                return;
            }
            if (!filePath.startsWith("docs/")) {
                report(
                    node,
                    new RuleError(`File path \`${filePath}\` is not inside docs/`, {
                        fix: fixer.insertTextBefore(node, `<!-- ${filePath} -->\n`)
                    })
                );
            }
        }
    };
};

const docsOnlyRule: TextlintFixableRuleModule = {
    linter: docsOnlyReporter,
    fixer: docsOnlyReporter
};

const noHeaderRule: TextlintRuleReporter = (context) => {
    const { Syntax, RuleError, report } = context;
    return {
        [Syntax.Header](node) {
            report(node, new RuleError("Header is not allowed"));
        }
    };
};

const tester = new TextLintTester();

tester.run("filePath", docsOnlyRule, {
    valid: [
        // valid with filePath
        {
            text: "Hello",
            filePath: "docs/guide.md"
        },
        // path that does not exist on disk
        {
            text: "Hello",
            filePath: "docs/nonexistent/nested/missing.md"
        },
        // path without an extension
        {
            text: "Hello",
            filePath: "docs/CODEOWNERS"
        },
        // explicit ext together with filePath still passes filePath unchanged
        {
            text: "Hello",
            filePath: "docs/note.txt",
            ext: ".md"
        }
    ],
    invalid: [
        // invalid with filePath and message
        {
            text: "Hello",
            filePath: "README.md",
            errors: [
                {
                    message: "File path `README.md` is not inside docs/"
                }
            ]
        },
        // path that does not exist on disk
        {
            text: "Hello",
            filePath: "/nonexistent/path/missing.md",
            errors: [
                {
                    message: "File path `/nonexistent/path/missing.md` is not inside docs/"
                }
            ]
        },
        // path without an extension
        {
            text: "Hello",
            filePath: "CODEOWNERS",
            errors: [
                {
                    message: "File path `CODEOWNERS` is not inside docs/"
                }
            ]
        },
        // fix (output) where the rule sees filePath
        {
            text: "Hello",
            filePath: "notes/draft.md",
            output: "<!-- notes/draft.md -->\nHello",
            errors: [
                {
                    message: "File path `notes/draft.md` is not inside docs/"
                }
            ]
        },
        // no filePath means context.getFilePath() is undefined
        {
            text: "Hello",
            errors: [
                {
                    message: "File path is undefined"
                }
            ]
        }
    ]
});

tester.run("filePath extension resolution", noHeaderRule, {
    valid: [
        // extension taken from filePath: ".txt" uses the text plugin, so "# heading" is not a Header node
        {
            text: "# heading",
            filePath: "docs/note.txt"
        },
        // explicit ext wins over the extension of filePath
        {
            text: "# heading",
            filePath: "docs/guide.md",
            ext: ".txt"
        }
    ],
    invalid: [
        // extension taken from filePath: ".md" uses the markdown plugin
        {
            text: "# heading",
            filePath: "docs/guide.md",
            errors: [
                {
                    message: "Header is not allowed"
                }
            ]
        },
        // path without an extension defaults to ".md"
        {
            text: "# heading",
            filePath: "docs/CODEOWNERS",
            errors: [
                {
                    message: "Header is not allowed"
                }
            ]
        },
        // explicit ext wins over the extension of filePath
        {
            text: "# heading",
            filePath: "docs/note.txt",
            ext: ".md",
            errors: [
                {
                    message: "Header is not allowed"
                }
            ]
        }
    ]
});

function captureTestsFromRun(context: Mocha.Context, runFn: () => void): Mocha.Test[] {
    let rootSuite = context.test?.parent;
    while (rootSuite?.parent) {
        rootSuite = rootSuite.parent;
    }
    if (!rootSuite) {
        throw new Error("Expected Mocha root suite");
    }
    const suitesBefore = rootSuite.suites.length;
    let createdSuite: Mocha.Suite | undefined;
    try {
        runFn();
    } finally {
        if (rootSuite.suites.length > suitesBefore) {
            createdSuite = rootSuite.suites.pop();
        }
    }
    if (!createdSuite) {
        throw new Error("Expected suite to be created");
    }
    return createdSuite.tests;
}

function runCapturedTest(test: Mocha.Test): Promise<unknown> {
    return new Promise((resolve) => {
        test.run((err?: unknown) => {
            resolve(err);
        });
    });
}

describe("filePath: invalid combinations and test names", () => {
    it("should reject inputPath together with filePath in valid", async function () {
        const tests = captureTestsFromRun(this, () => {
            tester.run("invalid-filepath-valid", docsOnlyRule, {
                valid: [
                    {
                        inputPath: path.join(__dirname, "fixtures/text/ok.md"),
                        filePath: "docs/ok.md"
                    }
                ]
            });
        });
        assert.strictEqual(tests.length, 1);
        const err = await runCapturedTest(tests[0]);
        assert.ok(err instanceof Error);
        assert.strictEqual(
            err.message,
            "Cannot specify both `inputPath` and `filePath`. Use `filePath` together with `text`."
        );
    });

    it("should reject inputPath together with filePath in invalid", async function () {
        const tests = captureTestsFromRun(this, () => {
            tester.run("invalid-filepath-invalid", docsOnlyRule, {
                invalid: [
                    {
                        inputPath: path.join(__dirname, "fixtures/text/ng.md"),
                        filePath: "ng.md",
                        output: "fixed",
                        errors: [
                            {
                                message: "File path `ng.md` is not inside docs/"
                            }
                        ]
                    }
                ]
            });
        });
        assert.strictEqual(tests.length, 2);
        for (const test of tests) {
            const err = await runCapturedTest(test);
            assert.ok(err instanceof Error);
            assert.strictEqual(
                err.message,
                "Cannot specify both `inputPath` and `filePath`. Use `filePath` together with `text`."
            );
        }
    });

    it("should throw the existing error when filePath is given without text", async function () {
        const validTests = captureTestsFromRun(this, () => {
            tester.run("filepath-without-text-valid", docsOnlyRule, {
                valid: [
                    {
                        filePath: "docs/guide.md"
                    }
                ]
            });
        });
        assert.strictEqual(validTests.length, 1);
        const validErr = await runCapturedTest(validTests[0]);
        assert.ok(validErr instanceof Error);
        assert.match(validErr.message, /valid should have text or inputPath property\./);

        const invalidTests = captureTestsFromRun(this, () => {
            tester.run("filepath-without-text-invalid", docsOnlyRule, {
                invalid: [
                    {
                        filePath: "README.md",
                        errors: []
                    }
                ]
            });
        });
        assert.strictEqual(invalidTests.length, 1);
        const invalidErr = await runCapturedTest(invalidTests[0]);
        assert.ok(invalidErr instanceof Error);
        assert.match(invalidErr.message, /invalid should have \{ text \} or \{ inputPath \} property\./);
    });

    it("should include filePath in test case names when provided and keep existing names otherwise", function () {
        const tests = captureTestsFromRun(this, () => {
            tester.run("filepath-test-names", docsOnlyRule, {
                valid: [
                    {
                        text: "Hello",
                        filePath: "docs/guide.md"
                    },
                    {
                        text: "Hello"
                    }
                ],
                invalid: [
                    {
                        text: "Hello",
                        filePath: "README.md",
                        output: "<!-- README.md -->\nHello",
                        errors: [
                            {
                                message: "File path `README.md` is not inside docs/"
                            }
                        ]
                    },
                    {
                        text: "Hello",
                        errors: [
                            {
                                message: "File path is undefined"
                            }
                        ]
                    }
                ]
            });
        });
        assert.deepStrictEqual(
            tests.map((test) => test.title),
            ["README.md: Hello", "Fixer: README.md: Hello", "Hello", "docs/guide.md: Hello", "Hello"]
        );
    });
});
