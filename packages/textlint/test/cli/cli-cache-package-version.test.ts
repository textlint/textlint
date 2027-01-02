import * as assert from "node:assert";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, test as base, vi } from "vitest";
import { cli } from "../../src/cli.js";
import { Logger } from "../../src/util/logger.js";

// The rule reads its state from a file, because a module is not loaded again in the same process
const RULE_CODE = `
const fs = require("node:fs");
const path = require("node:path");
const rule = (context) => ({
    [context.Syntax.Document](node) {
        if (fs.existsSync(path.join(__dirname, "report"))) {
            context.report(node, new context.RuleError("error of the updated rule"));
        }
    }
});
`;

const createProject = (directory: string) => {
    const modulesDirectory = path.join(directory, "node_modules");
    const configFile = path.join(directory, ".textlintrc.json");
    const targetFile = path.join(directory, "test.md");
    fs.writeFileSync(targetFile, "hello\n");
    vi.spyOn(Logger, "log").mockImplementation(() => {});
    vi.spyOn(Logger, "write").mockImplementation(() => {});
    return {
        installPackage(name: string, { version, report }: { version: string; report: boolean }) {
            const packageDirectory = path.join(modulesDirectory, name);
            fs.mkdirSync(packageDirectory, { recursive: true });
            fs.writeFileSync(path.join(packageDirectory, "package.json"), JSON.stringify({ name, version }));
            const exported = name.includes("preset") ? "{ rules: { rule }, rulesConfig: { rule: true } }" : "rule";
            fs.writeFileSync(path.join(packageDirectory, "index.js"), `${RULE_CODE}module.exports = ${exported};\n`);
            if (report) {
                fs.writeFileSync(path.join(packageDirectory, "report"), "");
            }
        },
        /** Run textlint with the cache, and return the exit status */
        lint(ruleName: string) {
            fs.writeFileSync(configFile, JSON.stringify({ rules: { [ruleName]: true } }));
            return cli.execute(
                `--cache --cache-strategy content --cache-location "${path.join(directory, ".textlintcache")}" ` +
                    `--config "${configFile}" --rules-base-directory "${modulesDirectory}" "${targetFile}"`
            );
        }
    };
};

const test = base.extend<{ project: ReturnType<typeof createProject> }>({
    project: async ({ onTestFinished }, use) => {
        const directory = fs.mkdtempSync(path.join(os.tmpdir(), "textlint-cli-cache-"));
        onTestFinished(() => {
            vi.restoreAllMocks();
            fs.rmSync(directory, { recursive: true, force: true });
        });
        await use(createProject(directory));
    }
});

// https://github.com/textlint/textlint/issues/281
describe("--cache with an updated package", () => {
    for (const [ruleName, packageName] of [
        ["example", "textlint-rule-example"],
        ["preset-example", "textlint-rule-preset-example"]
    ]) {
        test(`reports the error of the new version of ${packageName}`, async ({ project }) => {
            project.installPackage(packageName, { version: "1.0.0", report: false });
            assert.strictEqual(await project.lint(ruleName), 0);
            project.installPackage(packageName, { version: "1.1.0", report: true });
            assert.strictEqual(await project.lint(ruleName), 1);
        });
    }
    test("uses the cache while the version is the same", async ({ project }) => {
        project.installPackage("textlint-rule-example", { version: "1.0.0", report: false });
        assert.strictEqual(await project.lint("example"), 0);
        project.installPackage("textlint-rule-example", { version: "1.0.0", report: true });
        assert.strictEqual(await project.lint("example"), 0);
    });
});
