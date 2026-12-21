/**
 * @fileoverview github-style formatter.
 * @author thompson-tomo
 * @copyright 2015 James Thompson 2025. All rights reserved.
 */

"use strict";
import { appendFileSync } from "node:fs";
import type { TextlintResult } from "@textlint/types";

//------------------------------------------------------------------------------
// Helper Functions
//------------------------------------------------------------------------------

/**
 * Returns a canonical error level string based upon the error message passed in.
 * @param {object} message Individual message reported by textlint
 * @returns {String} Error level string
 */
function getMessageType(message: { fatal?: boolean; severity: number }): "error" | "warning" | "notice" {
    if (message.fatal || message.severity === 2) {
        return "error";
    } else if (message.severity === 1) {
        return "warning";
    } else if (message.severity === 3) {
        return "notice";
    } else {
        return "warning";
    }
}

/**
 * Percent-encode a character, e.g. "\n" -> "%0A".
 */
function percentEncode(char: string): string {
    return `%${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`;
}

/**
 * Escape a value used as the data part of a GitHub Actions workflow command.
 * Without this, a newline in the value could start a new (forged) workflow command.
 * Escapes `%`, `\r`, `\n`.
 * @see https://github.com/actions/toolkit/blob/main/packages/core/src/command.ts
 */
function escapeData(value: string): string {
    return value.replace(/[%\r\n]/g, percentEncode);
}

/**
 * Escape a value used as a property (e.g. `file=`, `title=`) of a GitHub Actions workflow command.
 * Escapes `%`, `\r`, `\n`, `:`, `,`.
 * @see https://github.com/actions/toolkit/blob/main/packages/core/src/command.ts
 */
function escapeProperty(value: string): string {
    return value.replace(/[%\r\n:,]/g, percentEncode);
}

const emptyCounts = () => ({ error: 0, warning: 0, notice: 0, fixable: 0 });
type Counts = ReturnType<typeof emptyCounts>;

const escapeCell = (ruleId: string): string =>
    ruleId
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll("|", "&#124;")
        .replace(/[\r\n]+/g, " ")
        .replace(/[\\`*_~[\]]/g, "\\$&");

const row = (ruleId: string, { error, warning, notice, fixable }: Counts): string =>
    `| ${escapeCell(ruleId)} | ${error} | ${warning} | ${notice} | ${fixable} | ${error + warning + notice} |`;

const formatSummary = (results: readonly TextlintResult[]): string => {
    const byRule = new Map<string, Counts>();
    const totals = emptyCounts();
    let filesWithViolations = 0;
    for (const { messages } of results) {
        if (messages.length > 0) {
            filesWithViolations++;
        }
        for (const message of messages) {
            const severity = getMessageType(message);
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
        "## textlint results",
        "",
        "### Rule violations",
        "",
        "| Rule | Error | Warning | Info | Fixable | Total |",
        "| --- | ---: | ---: | ---: | ---: | ---: |",
        ...ruleRows.map(([ruleId, counts]) => row(ruleId, counts)),
        row("All", totals),
        "",
        ...(totals.fixable > 0 ? ["Use `--fix --format stylish` to apply available fixes.", ""] : []),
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

//------------------------------------------------------------------------------
// Public Interface
//------------------------------------------------------------------------------

function formatter(results: TextlintResult[]) {
    let output = "";

    results.forEach(function (result) {
        const messages = result.messages;

        if (messages.length === 0) {
            return;
        }

        output += `::group::${escapeData(result.filePath)}\n`;

        // ::warning file={name},line={line},endLine={endLine},title={title}::{message} is the format used by github to generate annotations
        messages.forEach(function (message) {
            output += `::${getMessageType(message)} `;
            output += `file=${escapeProperty(result.filePath)},`;
            output += `line=${message.loc.start.line || 1},`;
            output += `endLine=${message.loc.end.line || message.loc.start.line || 1},`;
            output += `col=${message.loc.start.column || 1},`;
            output += `endColumn=${message.loc.end.column || message.loc.start.column || 1},`;
            output += `title=${escapeProperty(`TextLint${message.ruleId ? ` [${message.ruleId}]` : ""}`)}::`;
            output += `${escapeData(message.message.trim())}`;
            output += ` | ${message.loc.start.line || 1}:`;
            output += `${message.loc.start.column || 1}`;
            output += "\n";
        });
        output += "::endgroup::\n";
    });

    const summaryFile = process.env.GITHUB_STEP_SUMMARY;
    if (summaryFile) {
        try {
            appendFileSync(summaryFile, formatSummary(results), "utf8");
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            output += `::warning::Could not append the GitHub Actions step summary: ${escapeData(message)}\n`;
        }
    }
    return output;
}

export default formatter;
