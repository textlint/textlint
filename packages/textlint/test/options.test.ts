// LICENSE : MIT
"use strict";
import * as assert from "node:assert";
import * as path from "node:path";
import { describe, it } from "vitest";
import { CliOptions, options } from "../src/options.js";

// `parse` takes `process.argv`, so the first two items are ignored
const parse = (...args: string[]) => options.parse(["node", "textlint", ...args]);

describe("options", () => {
    describe("parse", () => {
        const patterns: { args: string[]; expected: Partial<CliOptions> }[] = [
            // files
            { args: ["a.md", "b.md"], expected: { _: ["a.md", "b.md"] } },
            { args: ["docs/**/*.md", "!a.md"], expected: { _: ["docs/**/*.md", "!a.md"] } },
            { args: ["a.md", "--fix", "b.md"], expected: { _: ["a.md", "b.md"], fix: true } },
            { args: ["--fix", "--", "--quiet"], expected: { _: ["--quiet"], fix: true, quiet: false } },
            // boolean
            { args: ["-h"], expected: { help: true } },
            { args: ["-hv"], expected: { help: true, version: true } },
            { args: ["--fix", "true"], expected: { _: ["true"], fix: true } },
            { args: ["--fix=true"], expected: { fix: true } },
            { args: ["--cache=false"], expected: { cache: false } },
            { args: ["--cache", "--no-cache"], expected: { cache: false } },
            { args: ["--no-color"], expected: { color: false } },
            { args: ["--no-textlintrc"], expected: { textlintrc: false } },
            { args: ["--dry-run"], expected: { dryRun: true } },
            // string
            { args: ["-f", "json"], expected: { format: "json" } },
            { args: ["-f=json"], expected: { format: "json" } },
            { args: ["-fjson"], expected: { format: "json" } },
            { args: ["-c.textlintrc", "a.md"], expected: { config: ".textlintrc", _: ["a.md"] } },
            { args: ["--format", "json", "--format", "unix"], expected: { format: "unix" } },
            { args: ["--config=a=b.json"], expected: { config: "a=b.json" } },
            { args: ["--config", "a,b"], expected: { config: "a,b" } },
            { args: ["--config", ""], expected: { config: "" } },
            { args: ["-o", "-"], expected: { outputFile: "-" } },
            { args: ["--config", "-2026.json"], expected: { config: "-2026.json" } },
            { args: ["--stdin", "--stdin-filename", "R M.md"], expected: { stdin: true, stdinFilename: "R M.md" } },
            { args: ["--cache-strategy", "content"], expected: { cacheStrategy: "content" } },
            // list
            { args: ["--rule", "a", "a.md"], expected: { rule: ["a"], _: ["a.md"] } },
            { args: ["--rule", "a", "--rule", "b"], expected: { rule: ["a", "b"] } },
            { args: ["--rule", "@scope/a, @scope/b"], expected: { rule: ["@scope/a", "@scope/b"] } },
            { args: ["--rule=[a,b]"], expected: { rule: ["a", "b"] } },
            { args: ["--rule", "'a'"], expected: { rule: ["a"] } },
            { args: ["--rule", ""], expected: { rule: [] } },
            {
                args: ["--rulesdir", `["Client, Inc./rules", 'a,b', c]`],
                expected: { rulesdir: ["Client, Inc./rules", "a,b", "c"] }
            },
            { args: ["--rulesdir", "it's,b's"], expected: { rulesdir: ["it's", "b's"] } },
            { args: ["--rulesdir", "C:\\my rules"], expected: { rulesdir: ["C:\\my rules"] } }
        ];
        patterns.forEach(({ args, expected }) => {
            it(`should parse ${JSON.stringify(args)}`, () => {
                const actual = parse(...args);
                const actualOfExpected = Object.fromEntries(
                    Object.keys(expected).map((key) => [key, actual[key as keyof CliOptions]])
                );
                assert.deepStrictEqual(actualOfExpected, expected);
            });
        });

        it("should set the default values", () => {
            const actual = parse();
            assert.deepStrictEqual(actual._, []);
            assert.strictEqual(actual.color, true);
            assert.strictEqual(actual.textlintrc, true);
            assert.strictEqual(actual.format, "stylish");
            assert.strictEqual(actual.cacheStrategy, "metadata");
            assert.strictEqual(actual.cacheLocation, path.resolve(process.cwd(), ".textlintcache"));
            assert.strictEqual(actual.ignorePath, path.resolve(process.cwd(), ".textlintignore"));
            assert.strictEqual(actual.config, undefined);
            assert.strictEqual(actual.rule, undefined);
            assert.ok(!actual.fix);
            assert.ok(!actual.help);
        });

        it("should parse a string as a command line", () => {
            const actual = options.parse(`--rule a --config "my config.json" 'a b.md'  c.md`);
            assert.deepStrictEqual(actual.rule, ["a"]);
            assert.strictEqual(actual.config, "my config.json");
            assert.deepStrictEqual(actual._, ["a b.md", "c.md"]);
        });

        it("should keep escaped quotes in a command line string", () => {
            const actual = options.parse(String.raw`--stdin-filename "Review \"draft copy\".md" a.md`);
            assert.strictEqual(actual.stdinFilename, String.raw`Review \"draft copy\".md`);
            assert.deepStrictEqual(actual._, ["a.md"]);
        });

        const errorPatterns: { args: string[]; message: RegExp }[] = [
            { args: ["--fixx"], message: /^Invalid option '--fixx' - perhaps you meant '--fix'\?$/ },
            {
                args: ["--ignorePath", "a"],
                message: /^Invalid option '--ignorePath' - perhaps you meant '--ignore-path'\?$/
            },
            { args: ["--DRY-RUN"], message: /^Invalid option '--DRY-RUN' - perhaps you meant '--dry-run'\?$/ },
            { args: ["--something-else"], message: /^Invalid option '--something-else'/ },
            { args: ["-z"], message: /^Invalid option '-z'/ },
            { args: ["--config"], message: /^Value for 'config' of type 'path::String' required\.$/ },
            { args: ["--config", "--fix"], message: /^Value for 'config' of type 'path::String' required\.$/ },
            { args: ["--config="], message: /'config'/ },
            { args: ["--rule"], message: /^Value for 'rule' of type '\[String\]' required\.$/ },
            { args: ["--fix=foo"], message: /"foo"/ },
            { args: ["--no-config"], message: /^Only use 'no-' prefix for Boolean options, not with 'config'\.$/ },
            {
                args: ["--cache-strategy", "foo"],
                message: /^Option cache-strategy: 'foo' not one of metadata or content\.$/
            }
        ];
        errorPatterns.forEach(({ args, message }) => {
            it(`should throw an error for ${JSON.stringify(args)}`, () => {
                assert.throws(() => parse(...args), { message });
            });
        });
    });

    describe("generateHelp", () => {
        it("should align the descriptions and show the values", () => {
            const lines = options.generateHelp().split("\n");
            [
                "textlint [options] file.md [file|dir|glob*]",
                "Options:",
                "  -h, --help                  Show help.",
                "  -c, --config path::String   Use configuration from this file or sharable config.",
                "  -o, --output-file path::String  Enable report to be written to a file.",
                "  --no-color                  Disable color in piped output.",
                "  --quiet                     Report errors only. - default: false",
                "  --rule [String]             Set rule package name.",
                "  --cache-strategy String     Strategy for detecting changed files. - either: metadata or content - default: metadata"
            ].forEach((line) => {
                assert.ok(lines.includes(line), `should include: ${line}`);
            });
        });
    });
});
