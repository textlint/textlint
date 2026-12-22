import * as assert from "node:assert";
import { ASTNodeTypes, type AnyTxtNode, type TxtDocumentNode } from "@textlint/ast-node-types";
import { test as testAST } from "@textlint/ast-tester";
import { TextlintKernel } from "@textlint/kernel";
import type { TextlintFixableRuleModule } from "@textlint/types";
import { describe, it } from "vitest";
import plugin from "../src/index.js";
import type { CommentsPluginOptions } from "../src/index.js";

const parse = (text: string, ext: string, options?: CommentsPluginOptions) => {
    const processor = new plugin.Processor(options);
    const ast = processor.processor(ext).preProcess(text) as TxtDocumentNode;
    testAST(ast as unknown as Record<string, unknown>);
    return ast;
};

const valueOf = (node: AnyTxtNode) => ("value" in node ? node.value : undefined);

/**
 * Return the types of the blocks and their prose.
 * A line ending in the prose is `\n`
 */
const blocksOf = (text: string, ext: string, options?: CommentsPluginOptions) => {
    const textOf = (node: AnyTxtNode): string => {
        if ("children" in node) {
            return (node.children as AnyTxtNode[]).map(textOf).join("");
        }
        return "value" in node ? String(node.value) : "";
    };
    return parse(text, ext, options).children.map((node) => [node.type, textOf(node)]);
};
const paragraphs = (...texts: string[]) => texts.map((text) => ["Paragraph", text]);

/**
 * Report every `from` in Str, and fix it to `to`
 */
const replaceRule = (from: string, to: string): TextlintFixableRuleModule => {
    const reporter: TextlintFixableRuleModule["fixer"] = ({
        Syntax,
        RuleError,
        report,
        getSource,
        fixer,
        locator
    }) => ({
        [Syntax.Str](node) {
            for (const { index } of getSource(node).matchAll(new RegExp(from, "g"))) {
                const range = [index, index + from.length] as const;
                report(
                    node,
                    new RuleError(from, { padding: locator.range(range), fix: fixer.replaceTextRange(range, to) })
                );
            }
        }
    });
    return { linter: reporter, fixer: reporter };
};
const kernelOptions = (ext: string, rule: TextlintFixableRuleModule) => ({
    ext,
    filePath: `file${ext}`,
    plugins: [{ pluginId: "comments", plugin }],
    rules: [{ ruleId: "rule", rule }]
});
const fix = async (text: string, ext: string, from: string, to: string) =>
    (await new TextlintKernel().fixText(text, kernelOptions(ext, replaceRule(from, to)))).output;
const lint = async (text: string, ext: string, from: string, to = "") =>
    (await new TextlintKernel().lintText(text, kernelOptions(ext, replaceRule(from, to)))).messages;

describe("CommentsProcessor", () => {
    describe("AST", () => {
        it("should have only the prose of comments with the positions in the source code", () => {
            const text = 'const a = "TODO"; // This is *a*.\n';
            const ast = parse(text, ".ts");
            assert.deepStrictEqual(ast.range, [0, text.length]);
            assert.strictEqual(ast.children.length, 1);
            const [paragraph] = ast.children as AnyTxtNode[];
            assert.strictEqual(paragraph.type, ASTNodeTypes.Paragraph);
            assert.strictEqual(paragraph.raw, "This is *a*.");
            assert.deepStrictEqual(paragraph.loc.start, { line: 1, column: 21 });
        });
        it("should have no children for code without comments", () => {
            assert.deepStrictEqual(parse("const a = 1;", ".ts").children, []);
            assert.deepStrictEqual(parse("", ".ts").children, []);
        });
        it("should have Break with the markers between lines", () => {
            const [paragraph] = parse("// a\n  // b\n", ".ts").children as unknown as { children: AnyTxtNode[] }[];
            assert.deepStrictEqual(
                paragraph.children.map((node) => ({ type: node.type, raw: node.raw, value: valueOf(node) })),
                [
                    { type: "Str", raw: "a", value: "a" },
                    { type: "Break", raw: "\n  // ", value: "\n" },
                    { type: "Str", raw: "b", value: "b" }
                ]
            );
        });
        it("should ignore BOM", () => {
            assert.deepStrictEqual(parse("\uFEFF// a", ".ts").children[0].range, [3, 4]);
        });
        it("should have the same prose for CRLF and CR", () => {
            const text = "/**\n * a\n * b\n *\n * - c\n */\n// d\n// e\n";
            const expected = blocksOf(text, ".ts");
            assert.deepStrictEqual(expected, [
                ["Paragraph", "a\nb"],
                ["List", "c"],
                ["Paragraph", "d\ne"]
            ]);
            assert.deepStrictEqual(blocksOf(text.replaceAll("\n", "\r\n"), ".ts"), expected);
            assert.deepStrictEqual(blocksOf(text.replaceAll("\n", "\r"), ".ts"), expected);
        });
    });

    describe("comments as prose", () => {
        it("should read consecutive line comments as one paragraph", () => {
            assert.deepStrictEqual(blocksOf("// a\n// b\n//\n// c\n\n// d\n", ".ts"), paragraphs("a\nb", "c", "d"));
        });
        it("should separate line comments after code, unless they are aligned", () => {
            assert.deepStrictEqual(
                blocksOf("a(); // a\nb(); // b\nc(); // c\n     // d\n// e\n", ".ts"),
                paragraphs("a", "b", "c\nd", "e")
            );
        });
        it("should separate comments with different markers", () => {
            assert.deepStrictEqual(blocksOf("//! a\n/// b\n// c\n", ".rs"), paragraphs("a", "b", "c"));
        });
        it("should remove ` * ` from block comments", () => {
            assert.deepStrictEqual(blocksOf("/*\n * a\n * b\n */", ".c"), paragraphs("a\nb"));
        });
        it("should read `*` as a list if other lines do not have it", () => {
            assert.deepStrictEqual(blocksOf("/*\n  a:\n\n  * b\n  * c\n*/", ".c"), [
                ["Paragraph", "a:"],
                ["List", "bc"]
            ]);
        });
        it("should read indented comments as paragraphs", () => {
            assert.deepStrictEqual(
                blocksOf('def f():\n    """\n        a\n        b\n    """\n', ".py"),
                paragraphs("a\nb")
            );
        });
        it("should read Markdown in comments", () => {
            assert.deepStrictEqual(blocksOf("/**\n * # Title\n *\n * ```\n * code\n * ```\n */", ".ts"), [
                ["Header", "Title"],
                ["CodeBlock", "code"]
            ]);
        });
        it("should keep code in code blocks", () => {
            const code = "if (a) {\n * }\n * @param\n * >>> b\n * //////";
            assert.deepStrictEqual(blocksOf(`/**\n * \`\`\`ts\n * ${code}\n * \`\`\`\n * a\n */`, ".ts"), [
                ["CodeBlock", code.replaceAll("\n * ", "\n")],
                ["Paragraph", "a"]
            ]);
        });
        it("should ignore decorations", () => {
            assert.deepStrictEqual(
                blocksOf("//////////\n// a\n//////////\n\n// ---- b ----\n\n/********\n * c    *\n ********/\n", ".ts"),
                paragraphs("a", "b", "c")
            );
        });
        it("should ignore shebang", () => {
            assert.deepStrictEqual(blocksOf("#!/bin/sh\n# a\n", ".sh"), paragraphs("a"));
        });
        it("should ignore directives of tools", () => {
            const text = [
                "// eslint-disable-next-line no-console",
                "// @ts-expect-error",
                "// prettier-ignore",
                "// a"
            ].join("\n");
            assert.deepStrictEqual(blocksOf(text, ".ts"), paragraphs("a"));
            assert.deepStrictEqual(blocksOf("x = 1  # noqa: E501\ny = 1  # type: ignore\n", ".py"), []);
            assert.deepStrictEqual(blocksOf("//go:generate stringer\n\n// a\n", ".go"), paragraphs("a"));
        });
        it("should ignore commented-out code", () => {
            assert.deepStrictEqual(blocksOf("// if (a) {\n//   b(c);\n// }\n// const d = 1;\n", ".ts"), []);
            assert.deepStrictEqual(blocksOf("// Call it (if needed).\n", ".ts"), paragraphs("Call it (if needed)."));
        });
        it("should ignore license notices", () => {
            assert.deepStrictEqual(
                blocksOf("/*\n * Module\n *\n * Copyright (c) 2026 foo\n * All rights reserved.\n */\n", ".ts"),
                paragraphs("Module")
            );
        });
    });

    describe("documentation comments", () => {
        it("should read the descriptions of JSDoc", () => {
            const text = [
                "/**",
                " * Summary",
                " * @param {{ a: string }} name - the name",
                " * @param [b=1] the option",
                " * @returns {Promise<string>} the result",
                " * @example",
                " * foo(TODO)",
                " * @deprecated use bar",
                " */"
            ].join("\n");
            assert.deepStrictEqual(
                blocksOf(text, ".ts"),
                paragraphs("Summary", "the name", "the option", "the result", "use bar")
            );
        });
        it("should read the descriptions of PHPDoc and Doxygen", () => {
            assert.deepStrictEqual(
                blocksOf("<?php\n/**\n * @param string $a the name\n * @return int the count\n */", ".php"),
                paragraphs("the name", "the count")
            );
            assert.deepStrictEqual(blocksOf("/// \\brief summary\n", ".cpp"), paragraphs("summary"));
        });
        it("should read XML documentation comments", () => {
            assert.deepStrictEqual(
                blocksOf(
                    '/// <summary>\n/// text\n/// </summary>\n/// <param name="a">the name</param>\n/// <code>\n/// TODO\n/// </code>\n',
                    ".cs"
                ),
                paragraphs("text", "the name")
            );
        });
        it("should separate prose by the tags of blocks, and keep the tags in sentences", () => {
            const blocks = (comment: string) => parse(comment, ".java").children.map((node) => [node.type, node.raw]);
            assert.deepStrictEqual(blocks("/** <p>a</p> <p>b</p> */"), paragraphs("a", "b"));
            assert.deepStrictEqual(blocks("/** <li><p>a</p></li> */"), paragraphs("a"));
            assert.deepStrictEqual(
                blocks("/** <summary>a</summary> <remarks>b <c>d</c></remarks> */"),
                paragraphs("a", "b <c>d</c>")
            );
            assert.deepStrictEqual(blocks("/** <b>a</b>: b */"), paragraphs("<b>a</b>: b"));
            assert.deepStrictEqual(blocks("/** See <a href='a'>b</a> */"), paragraphs("See <a href='a'>b</a>"));
            assert.deepStrictEqual(blocks("/** <code>a</code> is b */"), paragraphs("<code>a</code> is b"));
        });
        it("should ignore examples of a REPL", () => {
            assert.deepStrictEqual(blocksOf('"""\na\n\n>>> f(1)\n2\n\nb\n"""\n', ".py"), paragraphs("a", "b"));
        });
    });

    describe("textlint-disable", () => {
        it("should be Comment", () => {
            const { children } = parse("// textlint-disable\n/* textlint-enable rule */", ".ts");
            assert.deepStrictEqual(
                (children as AnyTxtNode[]).map((node) => [node.type, valueOf(node)]),
                [
                    ["Comment", " textlint-disable"],
                    ["Comment", " textlint-enable rule "]
                ]
            );
        });
    });

    describe("fix", () => {
        it("should fix comments and keep the code", async () => {
            assert.strictEqual(
                await fix("const foo = 'foo'; // foo\n/*\n * foo foo\n */\n", ".ts", "foo", "bar"),
                "const foo = 'foo'; // bar\n/*\n * bar bar\n */\n"
            );
        });
        it("should not write the end of the comment", async () => {
            assert.strictEqual(await fix("/* foo */ a();", ".ts", "foo", "*/"), "/* foo */ a();");
            assert.strictEqual(await fix("/* foo/ */ a();", ".ts", "foo", "*"), "/* foo/ */ a();");
            assert.strictEqual(await fix('"""foo"""', ".py", "foo", '"""'), '"""foo"""');
            assert.strictEqual(await fix("<!-- foo -->", ".xml", "foo", "--"), "<!-- foo -->");
            assert.strictEqual(await fix("<?php // foo", ".php", "foo", "?>"), "<?php // foo");
        });
        it("should not write a line ending", async () => {
            assert.strictEqual(await fix("// foo", ".ts", "foo", "a\nb"), "// foo");
        });
        it("should not write a backslash at the end of a line", async () => {
            assert.strictEqual(await fix("// foo\nint a;", ".c", "foo", "\\"), "// foo\nint a;");
        });
        it("should report the message without the unsafe fix", async () => {
            const [message] = await lint("/* foo */", ".ts", "foo", "*/");
            assert.strictEqual(message.message, "foo");
            assert.strictEqual(message.fix, undefined);
        });
    });

    describe("options", () => {
        it("should support files by the extension and by the file name", () => {
            const extensions = new plugin.Processor().availableExtensions();
            for (const extension of [".ts", ".py", ".yml", "Dockerfile", "Makefile"]) {
                assert.ok(extensions.includes(extension), extension);
            }
            assert.ok(!extensions.includes(".md"));
            assert.ok(!extensions.includes(".txt"));
        });
        it("should set the language of extensions", () => {
            const options = { extensions: { ".inc": "php", Justfile: "shell", ".json": false as const } };
            const extensions = new plugin.Processor(options).availableExtensions();
            assert.ok(extensions.includes(".inc"));
            assert.ok(extensions.includes("Justfile"));
            assert.ok(!extensions.includes(".json"));
            assert.deepStrictEqual(blocksOf("<?php // a", ".inc", options), paragraphs("a"));
        });
        it("should add a language", () => {
            const options: CommentsPluginOptions = {
                languages: {
                    foo: {
                        extensions: [".foo"],
                        lineComments: ["--"],
                        blockComments: [{ start: "{*", end: "*}" }],
                        strings: [{ start: '"', end: '"' }]
                    }
                }
            };
            assert.deepStrictEqual(blocksOf('a "-- no" -- a\n{* b *}', ".foo", options), paragraphs("a", "b"));
        });
        it("should replace a built-in language", () => {
            const options = { languages: { mine: { extensions: [".m"], lineComments: [";"] } } };
            assert.deepStrictEqual(blocksOf("; a\n% b", ".m", options), paragraphs("a"));
        });
        it("should detect the language of a shared extension", () => {
            assert.deepStrictEqual(blocksOf('#import "a.h"\n// a\n', ".m"), paragraphs("a"));
            assert.deepStrictEqual(blocksOf("x = 1; % a\n", ".m"), paragraphs("a"));
        });
        it("should throw an error for wrong options", () => {
            const create = (options: unknown) => () => new plugin.Processor(options as CommentsPluginOptions);
            assert.throws(create({ extensions: { ".a": "unknown" } }), /"extensions" has an unknown language/);
            assert.throws(create({ extensions: [".a"] }), /"extensions" should be an object/);
            assert.throws(create({ languages: { a: { lineComment: ["#"] } } }), /"languages.a.lineComment" is unknown/);
            assert.throws(
                create({ languages: { a: { lineComments: "#" } } }),
                /"languages.a.lineComments" should be an array/
            );
        });
    });

    it("should take linear time for repeated markers", () => {
        // They took more than 10 seconds when a part of the scanner was quadratic
        const texts: [ext: string, unit: string][] = [
            [".ts", "/** a */ "],
            [".ts", "= /["],
            [".awk", "  "],
            [".php", "<?php //?>"],
            [".sh", "<<A\n"],
            [".rs", "/*"]
        ];
        for (const [ext, unit] of texts) {
            const start = performance.now();
            parse(unit.repeat(20_000), ext);
            assert.ok(performance.now() - start < 5000, `${ext}: ${unit}`);
        }
    });
});
