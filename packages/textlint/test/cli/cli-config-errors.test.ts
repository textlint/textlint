// LICENSE : MIT
"use strict";
import * as assert from "node:assert";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, it, vi } from "vitest";
import { cli } from "../../src/cli.js";
import { Logger } from "../../src/util/logger.js";

describe("CLI: configuration loading errors", () => {
    let dir: string;
    let output: string[];

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "textlint-config-error-"));
        const modules = path.join(dir, "node_modules");
        fs.mkdirSync(modules);
        fs.mkdirSync(path.join(dir, "extra"));
        fs.writeFileSync(
            path.join(modules, "textlint-rule-nobad.js"),
            'module.exports = function (context) { return { Str(node) { if (node.value.includes("bad")) context.report(node, new context.RuleError("bad word")); } }; };'
        );
        fs.writeFileSync(path.join(dir, "extra", "noop.js"), "module.exports = function () { return {}; };");
        fs.writeFileSync(path.join(dir, "doc.md"), "This is bad.");
        output = [];
        vi.spyOn(Logger, "log").mockImplementation((...messages: unknown[]) => {
            output.push(messages.join(" "));
        });
        vi.spyOn(Logger, "write").mockImplementation((message: string) => {
            output.push(message);
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
        fs.rmSync(dir, { recursive: true, force: true });
    });

    const run = (extra: string[] = []) =>
        cli.execute([
            "node",
            "textlint",
            "-f",
            "json",
            "--rules-base-directory",
            path.join(dir, "node_modules"),
            ...extra,
            path.join(dir, "doc.md")
        ]);

    const writeConfig = (config: unknown) =>
        fs.writeFileSync(path.join(dir, ".textlintrc.json"), JSON.stringify(config));

    it("fails when a configured rule cannot be loaded and extra rules are given", async () => {
        writeConfig({ rules: { nobad: true, missing: true } });
        await assert.rejects(
            run(["--config", path.join(dir, ".textlintrc.json"), "--rulesdir", path.join(dir, "extra")]),
            /missing/
        );
    });

    it.each(["plugins", "filters"])("fails when a configured %s entry cannot be loaded", async (field) => {
        writeConfig({ rules: { nobad: true }, [field]: { missing: true } });
        await assert.rejects(
            run(["--config", path.join(dir, ".textlintrc.json"), "--rulesdir", path.join(dir, "extra")]),
            /missing/
        );
    });

    it("fails when an explicit --config file does not exist", async () => {
        const missing = path.join(dir, "absent.json");
        await assert.rejects(run(["--config", missing, "--rulesdir", path.join(dir, "extra")]), /absent.json/);
    });

    it("still runs valid configurations and command-line rules without a config file", async () => {
        writeConfig({ rules: { nobad: true } });
        assert.strictEqual(
            await run(["--config", path.join(dir, ".textlintrc.json"), "--rulesdir", path.join(dir, "extra")]),
            1
        );
        assert.match(output.join(""), /bad word/);
        fs.unlinkSync(path.join(dir, ".textlintrc.json"));
        assert.strictEqual(await run(["--rulesdir", path.join(dir, "extra")]), 0);
        writeConfig({ rules: { missing: true } });
        assert.strictEqual(await run(["--no-textlintrc", "--rulesdir", path.join(dir, "extra")]), 0);
    });
});
