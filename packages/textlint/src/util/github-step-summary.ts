// LICENSE : MIT
import { appendFile } from "node:fs/promises";
import type { TextlintResult } from "@textlint/types";
import { SeverityLevel } from "../shared/type/SeverityLevel.js";
import { Logger } from "./logger.js";

const emptyCounts = () => ({ error: 0, warning: 0, info: 0, fixable: 0 });
type Counts = ReturnType<typeof emptyCounts>;

const escapeCell = (ruleId: string): string =>
    ruleId
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll("|", "&#124;")
        .replace(/[\r\n]+/g, " ")
        .replace(/[\\`*_~[\]]/g, "\\$&");

const row = (ruleId: string, { error, warning, info, fixable }: Counts): string =>
    `| ${escapeCell(ruleId)} | ${error} | ${warning} | ${info} | ${fixable} | ${error + warning + info} |`;

const formatSummary = (results: readonly TextlintResult[]): string => {
    const byRule = new Map<string, Counts>();
    const totals = emptyCounts();
    let filesWithViolations = 0;
    for (const { messages } of results) {
        if (messages.length > 0) {
            filesWithViolations++;
        }
        for (const message of messages) {
            const severity =
                ("fatal" in message && message.fatal) || message.severity === SeverityLevel.error
                    ? "error"
                    : message.severity === SeverityLevel.info
                    ? "info"
                    : "warning";
            const ruleId = message.ruleId || "No rule";
            const counts = byRule.get(ruleId) ?? emptyCounts();
            const fixable = message.fix ? 1 : 0;
            counts[severity]++;
            counts.fixable += fixable;
            totals[severity]++;
            totals.fixable += fixable;
            byRule.set(ruleId, counts);
        }
    }

    const ruleRows = [...byRule].sort(([left], [right]) => left.localeCompare(right, "en"));
    return [
        "",
        "",
        "## Textlint results",
        "",
        "### Rule violations",
        "",
        "| Rule | Error | Warning | Info | Fixable | Total |",
        "| --- | ---: | ---: | ---: | ---: | ---: |",
        ...ruleRows.map(([ruleId, counts]) => row(ruleId, counts)),
        row("All", totals),
        "",
        ...(totals.fixable > 0 ? ["Rerun textlint with `--fix` to apply available fixes.", ""] : []),
        "### Files",
        "",
        "| State | Count |",
        "| --- | ---: |",
        `| Clean | ${results.length - filesWithViolations} |`,
        `| With violations | ${filesWithViolations} |`,
        `| Total | ${results.length} |`,
        ""
    ].join("\n");
};

export const appendGitHubStepSummary = async (filename: string, results: readonly TextlintResult[]): Promise<void> => {
    try {
        await appendFile(filename, formatSummary(results), "utf8");
    } catch (error) {
        Logger.warn("Could not append the GitHub Actions step summary:", error);
    }
};
