// LICENSE : MIT
"use strict";
import * as assert from "node:assert";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, it } from "vitest";
import { cli } from "../../src/cli.js";
import { Logger } from "../../src/util/logger.js";

const installRule = (projectDir: string, packageName: string, message: string) => {
    const packageDir = path.join(projectDir, "node_modules", packageName);
    fs.mkdirSync(packageDir, { recursive: true });
    fs.writeFileSync(
        path.join(packageDir, "index.js"),
        `module.exports = (context) => ({
            [context.Syntax.Str](node) {
                context.report(node, new context.RuleError(${JSON.stringify(message)}));
            }
        });`
    );
};

describe("CLI: lookup of packages that are not next to textlint", () => {
    const originalCwd = process.cwd();
    const originalLog = Logger.log;
    const originalWrite = Logger.write;
    const originalError = Logger.error;
    let tempDir: string;
    let configDir: string;
    let logs: string[];
    // Return the messages of the result
    const lint = async (args: string): Promise<string[]> => {
        logs.length = 0;
        await cli.execute(`${args} -f json file.md`);
        return logs.length > 0 && logs[0].startsWith("[")
            ? JSON.parse(logs[0]).flatMap((result: { messages: { message: string }[] }) =>
                  result.messages.map((message) => message.message)
              )
            : [];
    };
    beforeEach(() => {
        logs = [];
        Logger.log = (...messages: unknown[]) => {
            logs.push(messages.join(" "));
        };
        Logger.write = (message: string) => {
            logs.push(message);
        };
        Logger.error = () => {};
        tempDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "textlint-package-lookup-")));
        configDir = path.join(tempDir, "config");
        const cwd = path.join(tempDir, "cwd");
        fs.mkdirSync(configDir);
        fs.mkdirSync(cwd);
        fs.writeFileSync(path.join(configDir, ".textlintrc.json"), JSON.stringify({ rules: { "lookup-a": true } }));
        fs.writeFileSync(path.join(cwd, "file.md"), "text");
        process.chdir(cwd);
        installRule(cwd, "textlint-rule-lookup-a", "a in cwd");
        installRule(cwd, "textlint-rule-lookup-b", "b in cwd");
    });
    afterEach(() => {
        Logger.log = originalLog;
        Logger.write = originalWrite;
        Logger.error = originalError;
        process.chdir(originalCwd);
        fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it("should load a rule of --rule from the current working directory when there is no config file", async () => {
        assert.deepStrictEqual(await lint("--no-textlintrc --rule lookup-b"), ["b in cwd"]);
    });

    it("should load a rule from the directory of the config file", async () => {
        installRule(configDir, "textlint-rule-lookup-a", "a in config");
        assert.deepStrictEqual(await lint(`--config ${configDir}/.textlintrc.json`), ["a in config"]);
    });

    it("should load a rule of --rule from the directory of the config file", async () => {
        installRule(configDir, "textlint-rule-lookup-a", "a in config");
        installRule(configDir, "textlint-rule-lookup-b", "b in config");
        const messages = await lint(`--config ${configDir}/.textlintrc.json --rule lookup-b`);
        assert.deepStrictEqual(messages.sort(), ["a in config", "b in config"]);
    });

    it("should not load a rule from the current working directory when the config file is in another directory", async () => {
        assert.deepStrictEqual(await lint(`--config ${configDir}/.textlintrc.json`), []);
        await assert.rejects(lint(`--config ${configDir}/.textlintrc.json --rule lookup-b`), /Failed to load packages/);
    });

    it("should load a JavaScript config file only once with --rule", async () => {
        const countFile = path.join(tempDir, "count.txt");
        const configFile = path.join(configDir, "textlint.config.js");
        fs.writeFileSync(
            configFile,
            `require("node:fs").appendFileSync(${JSON.stringify(countFile)}, "x"); module.exports = { rules: {} };`
        );
        installRule(configDir, "textlint-rule-lookup-b", "b in config");
        assert.deepStrictEqual(await lint(`--config ${configFile} --rule lookup-b`), ["b in config"]);
        assert.strictEqual(fs.readFileSync(countFile, "utf-8"), "x");
    });
});
