// LICENSE : MIT
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, it, vi } from "vitest";
import { cli } from "../../src/cli.js";
import { Logger } from "../../src/util/logger.js";

describe("GitHub Actions step summary", () => {
    let directory: string;
    let ruleDirectory: string;
    let summaryFile: string;
    let reportFile: string;
    let cleanFile: string;
    const existingSummary = "## Existing step output";

    const lint = (format: string, ...files: string[]) =>
        cli.execute(
            `--no-textlintrc --format ${format} --rulesdir "${ruleDirectory}" ${files
                .map((file) => `"${file}"`)
                .join(" ")}`
        );

    beforeEach(() => {
        directory = fs.mkdtempSync(path.join(os.tmpdir(), "textlint-github-summary-"));
        ruleDirectory = path.join(directory, "rules");
        summaryFile = path.join(directory, "summary.md");
        reportFile = path.join(directory, "report.md");
        cleanFile = path.join(directory, "clean.md");
        fs.mkdirSync(ruleDirectory);
        fs.writeFileSync(path.join(directory, "package.json"), '{"type":"module"}');
        fs.copyFileSync(
            path.join(__dirname, "fixtures/fixer-rules/fixer-rule-replace.js"),
            path.join(ruleDirectory, "fixer-rule-replace.js")
        );
        fs.writeFileSync(summaryFile, existingSummary);
        fs.writeFileSync(reportFile, "The note is fix.\n");
        fs.writeFileSync(cleanFile, "This page is ready.\n");
        vi.stubEnv("GITHUB_STEP_SUMMARY", summaryFile);
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
        fs.rmSync(directory, { recursive: true, force: true });
    });

    it("appends a summary while printing the GitHub annotation", async () => {
        const stdout = vi.spyOn(Logger, "write").mockImplementation(() => {});
        assert.equal(await lint("github", reportFile, cleanFile), 1);
        assert.match(stdout.mock.calls[0][0], /::error file=.*report\.md/);

        const summary = fs.readFileSync(summaryFile, "utf8");
        assert.ok(summary.startsWith(`${existingSummary}\n\n## Textlint results\n`));
        assert.ok(summary.includes("| fixer-rule-replace | 1 | 0 | 0 | 1 | 1 |"));
        assert.ok(summary.includes("| All | 1 | 0 | 0 | 1 | 1 |"));
        assert.ok(summary.includes("| Clean | 1 |"));
        assert.ok(summary.includes("| With violations | 1 |"));
        assert.ok(summary.includes("| Total | 2 |"));
        assert.ok(summary.includes("`--fix --format stylish`"));

        const status = await cli.execute(
            `--no-textlintrc --rulesdir "${ruleDirectory}" --fix --format stylish "${reportFile}"`
        );
        assert.equal(status, 0);
        assert.equal(fs.readFileSync(reportFile, "utf8"), "The note is fixed.\n");
    });

    it("summarizes clean results only in GitHub format", async () => {
        vi.spyOn(Logger, "write").mockImplementation(() => {});
        assert.equal(await lint("github", cleanFile), 0);
        const summary = fs.readFileSync(summaryFile, "utf8");
        assert.ok(summary.includes("| All | 0 | 0 | 0 | 0 | 0 |"));
        assert.ok(summary.includes("| Clean | 1 |"));
        assert.ok(summary.includes("| With violations | 0 |"));
        assert.ok(!summary.includes("`--fix`"));

        assert.equal(await lint("json", reportFile), 1);
        assert.equal(fs.readFileSync(summaryFile, "utf8"), summary);
    });

    it("keeps the lint status on an unsuccessful summary write", async () => {
        vi.stubEnv("GITHUB_STEP_SUMMARY", path.join(directory, "unavailable", "summary.md"));
        const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
        assert.equal(await lint("github", cleanFile), 0);
        assert.match(String(stderr.mock.calls[0]?.[0]), /Could not append the GitHub Actions step summary/);
    });
});
