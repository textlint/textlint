// LICENSE : MIT
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, test as base, vi } from "vitest";
import { cli } from "../../src/cli.js";
import { Logger } from "../../src/util/logger.js";

const createProject = (directory: string) => {
    const ruleDirectory = path.join(directory, "rules");
    const summaryFile = path.join(directory, "summary.md");
    const reportFile = path.join(directory, "report.md");
    const cleanFile = path.join(directory, "clean.md");
    fs.mkdirSync(ruleDirectory);
    fs.writeFileSync(path.join(directory, "package.json"), '{"type":"module"}');
    fs.copyFileSync(
        path.join(__dirname, "fixtures/fixer-rules/fixer-rule-replace.js"),
        path.join(ruleDirectory, "fixer-rule-replace.js")
    );
    fs.writeFileSync(summaryFile, "## Existing step output");
    fs.writeFileSync(reportFile, "The note is fix.\n");
    fs.writeFileSync(cleanFile, "This page is ready.\n");
    vi.stubEnv("GITHUB_STEP_SUMMARY", summaryFile);
    const lint = (format: string, ...files: string[]) =>
        cli.execute(
            `--no-textlintrc --format ${format} --rulesdir "${ruleDirectory}" ${files
                .map((file) => `"${file}"`)
                .join(" ")}`
        );

    const stdout = vi.spyOn(Logger, "write").mockImplementation(() => {});
    return { ruleDirectory, summaryFile, reportFile, cleanFile, lint, stdout };
};

const test = base.extend<{ project: ReturnType<typeof createProject> }>({
    project: async ({ onTestFinished }, use) => {
        const directory = fs.mkdtempSync(path.join(os.tmpdir(), "textlint-github-summary-"));
        onTestFinished(() => {
            vi.unstubAllEnvs();
            vi.restoreAllMocks();
            fs.rmSync(directory, { recursive: true, force: true });
        });
        await use(createProject(directory));
    }
});

describe("GitHub Actions step summary", () => {
    test("appends a summary while printing the GitHub annotation", async ({ project }) => {
        const { lint, reportFile, cleanFile, summaryFile, stdout, ruleDirectory } = project;
        assert.equal(await lint("github", reportFile, cleanFile), 1);
        assert.match(stdout.mock.calls[0][0], /::error file=.*report\.md/);
        expect(fs.readFileSync(summaryFile, "utf8")).toMatchInlineSnapshot(`
          "## Existing step output

          ## Textlint results

          ### Rule violations

          | Rule | Error | Warning | Info | Fixable | Total |
          | --- | ---: | ---: | ---: | ---: | ---: |
          | fixer-rule-replace | 1 | 0 | 0 | 1 | 1 |
          | All | 1 | 0 | 0 | 1 | 1 |

          Use \`--fix --format stylish\` to apply available fixes.

          ### Files

          | State | Count |
          | --- | ---: |
          | Clean | 1 |
          | With violations | 1 |
          | Total | 2 |
          "
        `);

        const status = await cli.execute(
            `--no-textlintrc --rulesdir "${ruleDirectory}" --fix --format stylish "${reportFile}"`
        );
        assert.equal(status, 0);
        assert.equal(fs.readFileSync(reportFile, "utf8"), "The note is fixed.\n");
    });

    test("summarizes clean results only in GitHub format", async ({ project }) => {
        const { lint, cleanFile, reportFile, summaryFile } = project;
        assert.equal(await lint("github", cleanFile), 0);
        const summary = fs.readFileSync(summaryFile, "utf8");
        expect(summary).toMatchInlineSnapshot(`
          "## Existing step output

          ## Textlint results

          ### Rule violations

          | Rule | Error | Warning | Info | Fixable | Total |
          | --- | ---: | ---: | ---: | ---: | ---: |
          | All | 0 | 0 | 0 | 0 | 0 |

          ### Files

          | State | Count |
          | --- | ---: |
          | Clean | 1 |
          | With violations | 0 |
          | Total | 1 |
          "
        `);

        assert.equal(await lint("json", reportFile), 1);
        assert.equal(fs.readFileSync(summaryFile, "utf8"), summary);
    });

    test("returns a warning without changing the lint status when the summary cannot be written", async ({
        project
    }) => {
        const { lint, cleanFile, reportFile, summaryFile, stdout } = project;
        vi.stubEnv("GITHUB_STEP_SUMMARY", path.join(summaryFile, "unavailable.md"));
        assert.equal(await lint("github", cleanFile), 0);
        expect(stdout).toHaveBeenCalledWith(
            expect.stringMatching(/^::warning::Could not append the GitHub Actions step summary/)
        );

        assert.equal(await lint("github", reportFile), 1);
        assert.match(stdout.mock.calls[1][0], /::error file=.*report\.md/);
        assert.match(stdout.mock.calls[1][0], /::endgroup::\n::warning::Could not append/);
    });
});
