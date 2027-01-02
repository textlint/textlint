import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "vitest";
import { createLinter, loadTextlintrc } from "../../src/index.js";
import { cli } from "../../src/cli.js";
import { Logger } from "../../src/util/logger.js";

type Result = { filePath: string; messages: { ruleId: string; message: string }[] };

const createRule = (name: string) => `
module.exports = (context, options) => ({
    [context.Syntax.Str](node) {
        context.report(node, new context.RuleError("${name}:" + (options.max ?? "default")));
    }
});`;
const packages: Record<string, string> = {
    "textlint-rule-a": createRule("a"),
    "textlint-rule-b": createRule("b"),
    "textlint-rule-strong": `
module.exports = (context) => ({
    [context.Syntax.Strong](node) {
        context.report(node, new context.RuleError("strong"));
    }
});`,
    "textlint-rule-preset-p": `
const rule = (context, options) => ({
    [context.Syntax.Str](node) {
        context.report(node, new context.RuleError("max:" + options.max));
    }
});
module.exports = { rules: { length: rule, off: rule }, rulesConfig: { length: { max: 100 }, off: { max: 1 } } };`,
    "textlint-rule-preset-q": `
const reporter = (context) => ({
    [context.Syntax.Str](node) {
        context.report(node, new context.RuleError("reported"));
    }
});
module.exports = { rules: { reporter, silent: () => ({}) }, rulesConfig: { reporter: true, silent: true } };`,
    "textlint-filter-rule-all": `
module.exports = (context) => ({
    [context.Syntax.Document](node) {
        context.shouldIgnore(node.range, {});
    }
});`
};
// It is strong emphasis only with the option `cjkFriendlyEmphasis` of the Markdown plugin
const CJK_STRONG = "**強調。**この文";

describe("per-file config", () => {
    let dir: string;
    let outputs: string[];
    let errors: string[];
    const original = { log: Logger.log, write: Logger.write, error: Logger.error, warn: Logger.warn };
    beforeEach(() => {
        dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "textlint-per-file-config-")));
        for (const [name, code] of Object.entries(packages)) {
            write(`node_modules/${name}/package.json`, JSON.stringify({ name, version: "1.0.0", main: "index.js" }));
            write(`node_modules/${name}/index.js`, code);
        }
        fs.mkdirSync(path.join(dir, "node_modules/@textlint"));
        fs.symlinkSync(
            path.join(__dirname, "../../../@textlint/textlint-plugin-markdown"),
            path.join(dir, "node_modules/@textlint/textlint-plugin-markdown"),
            "junction"
        );
        outputs = [];
        errors = [];
        Logger.log = (...message) => void outputs.push(message.join(" "));
        Logger.write = (message) => void outputs.push(message);
        Logger.error = (...message) => void errors.push(message.join(" "));
        Logger.warn = (...message) => void errors.push(message.join(" "));
    });
    afterEach(() => {
        Object.assign(Logger, original);
        fs.rmSync(dir, { recursive: true, force: true });
    });
    const write = (file: string, content: string) => {
        const filePath = path.join(dir, file);
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        fs.writeFileSync(filePath, content);
    };
    const writeConfig = (config: unknown) => write(".textlintrc.json", JSON.stringify(config));
    const run = (args: string[], { config = ".textlintrc.json", text }: { config?: string; text?: string } = {}) =>
        cli.execute(
            [
                "node",
                "textlint",
                "--config",
                path.join(dir, config),
                "--rules-base-directory",
                path.join(dir, "node_modules"),
                ...args
            ],
            text
        );
    const lint = async (files: string[], args: string[] = [], config?: string) => {
        outputs = [];
        await run(["--format", "json", ...args, ...files.map((file) => path.join(dir, file))], { config });
        const results: Result[] = JSON.parse(outputs.join(""));
        return Object.fromEntries(
            results.map((result) => [
                path.relative(dir, result.filePath).split(path.sep).join("/"),
                result.messages.map((message) => message.message).sort()
            ])
        );
    };
    const loadLinter = async (cwd = dir) =>
        createLinter({
            cwd,
            descriptor: await loadTextlintrc({
                configFilePath: path.join(dir, ".textlintrc.json"),
                node_modulesDir: path.join(dir, "node_modules")
            })
        });

    describe("rules", () => {
        it("should use only the rules of the first entry that matches the file", async () => {
            writeConfig([
                { files: ["src/generated/**"] },
                { files: ["src/**", "**/*.txt"], rules: { a: true } },
                { files: ["**/*"], rules: { a: { max: 3 }, b: true } }
            ]);
            for (const file of ["src/generated/a.md", "src/a.md", "docs/a.txt", "a.md", ".github/a.md"]) {
                write(file, "text");
            }
            assert.deepStrictEqual(await lint(["."]), {
                "src/generated/a.md": [],
                "src/a.md": ["a:default"],
                "docs/a.txt": ["a:default"],
                "a.md": ["a:3", "b:default"],
                ".github/a.md": ["a:3", "b:default"]
            });
            assert.deepStrictEqual(errors, []);
        });
        it("should accept a pattern that starts with ./", async () => {
            writeConfig([
                { files: ["./docs/**/*.md"], rules: { a: true } },
                { files: ["**/*"], rules: { b: true } }
            ]);
            write("docs/a.md", "text");
            write("a.md", "text");
            assert.deepStrictEqual(await lint(["."]), { "docs/a.md": ["a:default"], "a.md": ["b:default"] });
        });
        it("should not share the options of a preset between entries", async () => {
            writeConfig([
                { files: ["a.md"], rules: { "preset-p": true } },
                { files: ["**/*"], rules: { "preset-p": { length: { max: 95 }, off: false } } }
            ]);
            write("a.md", "text");
            write("b.md", "text");
            assert.deepStrictEqual(await lint(["."]), { "a.md": ["max:1", "max:100"], "b.md": ["max:95"] });
        });
        it("should add the rules of the command line to every file", async () => {
            writeConfig([{ files: ["a.md"], rules: { a: true } }]);
            write("a.md", "text");
            write("b.md", "text");
            assert.deepStrictEqual(await lint(["."], ["--rule", "b"]), {
                "a.md": ["a:default", "b:default"],
                "b.md": ["b:default"]
            });
        });
        it("should accept aliases of YAML", async () => {
            write(
                ".textlintrc.yml",
                [
                    `- files: ["a.md"]`,
                    `  rules: &rules`,
                    `    a: { max: 5 }`,
                    `- files: ["**/*"]`,
                    `  rules:`,
                    `    <<: *rules`,
                    `    b: true`
                ].join("\n")
            );
            write("a.md", "text");
            write("b.md", "text");
            assert.deepStrictEqual(await lint(["."], [], ".textlintrc.yml"), {
                "a.md": ["a:5"],
                "b.md": ["a:5", "b:default"]
            });
        });
        it("should accept a variable of JavaScript", async () => {
            write(
                ".textlintrc.js",
                `const rules = { a: { max: 5 } };
module.exports = [{ files: ["a.md"], rules }, { files: ["**/*"], rules: { ...rules, b: true } }];`
            );
            write("a.md", "text");
            write("b.md", "text");
            assert.deepStrictEqual(await lint(["."], [], ".textlintrc.js"), {
                "a.md": ["a:5"],
                "b.md": ["a:5", "b:default"]
            });
        });
        it("should report that there are no rules when no entry has rules", async () => {
            writeConfig([{ files: ["**/*"], rules: { "preset-p": { length: false, off: false } } }]);
            write("a.md", "text");
            assert.strictEqual(await run([path.join(dir, "a.md")]), 1);
            assert.match(outputs.join(""), /No rules found/);
        });
    });

    describe("plugins and filters", () => {
        it("should use the plugin options of the entry, also for the built-in plugin", async () => {
            const rules = { strong: true };
            writeConfig([
                { files: ["docs/**"], plugins: { "@textlint/markdown": { cjkFriendlyEmphasis: true } }, rules },
                { files: ["**/*.custom"], plugins: { "@textlint/markdown": { extensions: [".custom"] } }, rules },
                { files: ["**/*"], rules }
            ]);
            write("docs/a.md", CJK_STRONG);
            write("b.md", CJK_STRONG);
            write("c.custom", "**strong**");
            // The files of all entries are found from a directory
            assert.deepStrictEqual(await lint(["."]), { "docs/a.md": ["strong"], "b.md": [], "c.custom": ["strong"] });
        });
        it("should skip a file that only the plugins of another entry support", async () => {
            writeConfig([
                { files: ["docs/**"], rules: { a: true } },
                {
                    files: ["**/*"],
                    plugins: { "@textlint/markdown": { extensions: [".custom"] } },
                    rules: { a: true }
                }
            ]);
            write("docs/a.custom", "text");
            write("b.custom", "text");
            assert.deepStrictEqual(await lint(["."]), { "b.custom": ["a:default"] });

            const linter = await loadLinter();
            assert.deepStrictEqual((await linter.lintText("text", "docs/a.custom")).messages, []);
            assert.strictEqual((await linter.fixText("text", "docs/a.custom")).output, "text");
            await assert.rejects(linter.lintText("text", "a.unknown"), /Not found available plugin/);
        });
        it("should use the filter rules of the entry", async () => {
            writeConfig([
                { files: ["docs/**"], filters: { all: true }, rules: { a: true } },
                { files: ["**/*"], rules: { a: true } }
            ]);
            write("docs/a.md", "text");
            write("b.md", "text");
            assert.deepStrictEqual(await lint(["."]), { "docs/a.md": [], "b.md": ["a:default"] });
        });
    });

    describe("files that match no entry", () => {
        it("should print a notice without changing the output and the exit status", async () => {
            writeConfig([{ files: ["docs/**"], rules: { a: true } }, { files: ["old/**"] }]);
            write("old/a.md", "text");
            for (let i = 1; i <= 7; i++) {
                write(`other/${i}.md`, "text");
            }
            const status = await run(["--format", "json", dir]);
            assert.strictEqual(status, 0);
            assert.strictEqual(JSON.parse(outputs.join("")).length, 8);
            assert.strictEqual(errors.length, 1);
            assert.match(errors[0], /^7 files match no entry of the textlint config/);
            assert.match(errors[0], /- and 2 more/);
            assert.doesNotMatch(errors[0], /old/);
        });
        it("should print a notice for the text of stdin", async () => {
            writeConfig([{ files: ["docs/**"], rules: { a: true } }]);
            await run(["--stdin", "--stdin-filename", path.join(dir, "a.md")], { text: "text" });
            assert.match(errors.join(""), /^1 file matches no entry/);
        });
    });

    describe("createLinter", () => {
        it("should select the entry with the path of a text", async () => {
            writeConfig([
                { files: ["src/**"], rules: { a: true } },
                { files: ["../**/*.txt"], rules: { b: true } }
            ]);
            const messages = async (cwd: string, filePath: string) =>
                (await (await loadLinter(cwd)).lintText("text", filePath)).messages.map((message) => message.message);
            assert.deepStrictEqual(await messages(dir, "src/not-saved.md"), ["a:default"]);
            // Patterns are relative to the directory of the config, and not to the current directory
            assert.deepStrictEqual(await messages(path.join(dir, "src"), "not-saved.md"), ["a:default"]);
            assert.deepStrictEqual(await messages(dir, path.join(dir, "src/not-saved.md")), ["a:default"]);
            assert.deepStrictEqual(await messages(dir, "../outside/a.txt"), ["b:default"]);
            assert.deepStrictEqual(await messages(dir, "other.md"), []);
        });
    });

    describe("--cache", () => {
        it("should lint a cached file again when its entry changes", async () => {
            const cache = ["--cache", "--cache-location", path.join(dir, "cache")];
            const config = (max: boolean) => [
                {
                    files: ["**/*"],
                    rules: { "preset-p": { length: false, off: max ? { max: 9 } : false }, strong: true }
                }
            ];
            write("a.md", "text");
            writeConfig(config(false));
            assert.deepStrictEqual(await lint(["a.md"], cache), { "a.md": [] });
            writeConfig(config(true));
            assert.deepStrictEqual(await lint(["a.md"], cache), { "a.md": ["max:9"] });
        });
    });

    describe("cache of createLinter", () => {
        // https://github.com/textlint/textlint/issues/2162
        it("should lint a cached file again when a disabled rule of a preset is enabled", async () => {
            const lintWithCache = async (reporter: unknown) => {
                writeConfig({ rules: { "preset-q": { reporter } } });
                const linter = createLinter({
                    cache: true,
                    cacheLocation: path.join(dir, "cache"),
                    descriptor: await loadTextlintrc({
                        configFilePath: path.join(dir, ".textlintrc.json"),
                        node_modulesDir: path.join(dir, "node_modules")
                    })
                });
                const results = await linter.lintFiles([path.join(dir, "a.md")]);
                return results.flatMap((result) => result.messages.map((message) => message.message));
            };
            write("a.md", "text");
            assert.deepStrictEqual(await lintWithCache(false), []);
            assert.deepStrictEqual(await lintWithCache({}), ["reported"]);
        });
    });

    describe("--print-config", () => {
        const config = [
            { files: ["src/**"], rules: { "preset-p": { off: false } } },
            { files: ["**/*"], rules: { b: true } }
        ];
        it("should print the config for the file", async () => {
            writeConfig(config);
            // The file does not exist
            assert.strictEqual(await run(["--print-config", path.join(dir, "src/a.md")]), 0);
            const printed = JSON.parse(outputs.join(""));
            assert.deepStrictEqual(printed.rule, [{ id: "p/length", options: { max: 100 } }]);
            assert.strictEqual(printed.entries, undefined);
        });
        it("should print all entries without a file", async () => {
            writeConfig(config);
            assert.strictEqual(await run(["--print-config"]), 0);
            const printed = JSON.parse(outputs.join(""));
            assert.deepStrictEqual(
                printed.entries.map((entry: { files: string[]; rule: unknown[] }) => [entry.files, entry.rule.length]),
                [
                    [["src/**"], 1],
                    [["**/*"], 1]
                ]
            );
        });
        it("should not accept two files", async () => {
            writeConfig(config);
            assert.strictEqual(await run(["--print-config", "a.md", "b.md"]), 1);
            assert.match(errors.join(""), /only one file/);
        });
    });

    describe("errors of the config", () => {
        const entry = { files: ["**/*.md"], rules: { a: true } };
        const cases: [string, unknown, RegExp][] = [
            ["no files", [entry, { rules: { a: true } }], /Entry 2 of the config has no `files`/],
            ["empty files", [{ files: [], rules: {} }], /`files` of entry 1/],
            ["files is a string", [{ files: "**/*.md", rules: {} }], /`files` of entry 1/],
            ["files in an object", entry, /`files` can be used only in a list/],
            [
                "a rule that is not installed",
                [entry, { files: ["a/**"], rules: { missing: true } }],
                /Entry 2 of the config \(files: \["a\/\*\*"\]\).*missing/s
            ],
            [
                "a plugin that is not installed",
                [{ files: ["a/**"], plugins: ["missing"], rules: {} }],
                /Entry 1 of the config.*missing/s
            ]
        ];
        it.each(cases)("should fail: %s", async (_name, config, pattern) => {
            writeConfig(config);
            write("a.md", "text");
            await assert.rejects(run([path.join(dir, "a.md")]), pattern);
            assert.deepStrictEqual(outputs, []);
        });
    });
});
