/**
 * @fileoverview github-style formatter.
 * @author thompson-tomo
 * @copyright 2015 James Thompson 2025. All rights reserved.
 */

"use strict";
import { appendFileSync, existsSync } from "node:fs";
import path from "node:path";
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

/**
 * The file table lists at most this number of files.
 * A step summary is limited in size, so the rest of the files is shown as a count.
 */
const MAX_FILE_ROWS = 50;

const escapeCell = (text: string): string =>
    text
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll("|", "&#124;")
        .replace(/[\r\n]+/g, " ")
        .replace(/[\\`*_~[\]]/g, "\\$&");

const total = ({ error, warning, notice }: Counts): number => error + warning + notice;

const row = (label: string, { error, warning, notice, fixable }: Counts): string =>
    `| ${label} | ${error} | ${warning} | ${notice} | ${fixable} |`;

const totalRow = ({ error, warning, notice, fixable }: Counts): string =>
    `| **Total** | **${error}** | **${warning}** | **${notice}** | **${fixable}** |`;

/**
 * Sort by the number of problems in descending order, then by the name
 */
const byProblems = ([leftName, left]: [string, Counts], [rightName, right]: [string, Counts]): number =>
    total(right) - total(left) || leftName.localeCompare(rightName, "en");

/**
 * Returns the file path from the root of the repository with `/` as the separator.
 * Returns undefined if the file is outside the workspace.
 */
const toRepositoryPath = (filePath: string, workspace: string): string | undefined => {
    // A relative file path, such as --stdin-filename, is relative to the current directory
    const relativePath = path.relative(workspace, path.resolve(filePath));
    const isOutside =
        relativePath === ".." || relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath);
    if (relativePath === "" || isOutside) {
        return undefined;
    }
    return relativePath.split(path.sep).join("/");
};

/**
 * Creates a function that returns the cell of a file.
 * The cell links to the file at the commit of the workflow run when GitHub Actions provides the repository and the commit,
 * and the repository is checked out at the root of the workspace.
 */
const createFileCell = (env: NodeJS.ProcessEnv): ((filePath: string) => string) => {
    const workspace = env.GITHUB_WORKSPACE || process.cwd();
    const { GITHUB_SERVER_URL: serverUrl, GITHUB_REPOSITORY: repository, GITHUB_SHA: sha } = env;
    // The path in a link is from the root of the repository.
    // It is the path from the workspace only when the repository is checked out at the root of the workspace.
    const canLink = Boolean(serverUrl && repository && sha) && existsSync(path.join(workspace, ".git"));
    return (filePath) => {
        const repositoryPath = toRepositoryPath(filePath, workspace);
        if (!repositoryPath) {
            return escapeCell(filePath);
        }
        if (!canLink) {
            return escapeCell(repositoryPath);
        }
        const encodedPath = repositoryPath.split("/").map(encodeURIComponent).join("/");
        return `[${escapeCell(repositoryPath)}](${serverUrl}/${repository}/blob/${sha}/${encodedPath})`;
    };
};

const formatSummary = (results: readonly TextlintResult[], env: NodeJS.ProcessEnv): string => {
    const byRule = new Map<string, Counts>();
    const byFile: [string, Counts][] = [];
    const totals = emptyCounts();
    for (const { filePath, messages } of results) {
        if (messages.length === 0) {
            continue;
        }
        const fileCounts = emptyCounts();
        for (const message of messages) {
            const severity = getMessageType(message);
            const ruleId = message.ruleId || "No rule";
            const ruleCounts = byRule.get(ruleId) ?? emptyCounts();
            byRule.set(ruleId, ruleCounts);
            for (const counts of [ruleCounts, fileCounts, totals]) {
                counts[severity]++;
                counts.fixable += message.fix ? 1 : 0;
            }
        }
        byFile.push([filePath, fileCounts]);
    }

    const lines = [
        "",
        "",
        "## textlint results",
        "",
        `- Files checked: **${results.length}**`,
        `- Files with problems: **${byFile.length}**`,
        ""
    ];
    if (byFile.length === 0) {
        return lines.join("\n");
    }
    const fileCell = createFileCell(env);
    const fileRows = byFile.sort(byProblems);
    const hiddenFiles = fileRows.length - MAX_FILE_ROWS;
    lines.push(
        "| File | Error | Warning | Info | Fixable |",
        "| --- | ---: | ---: | ---: | ---: |",
        ...fileRows.slice(0, MAX_FILE_ROWS).map(([filePath, counts]) => row(fileCell(filePath), counts)),
        ...(hiddenFiles > 0 ? [`| and ${hiddenFiles} more ${hiddenFiles === 1 ? "file" : "files"} | | | | |`] : []),
        totalRow(totals),
        "",
        "| Rule | Error | Warning | Info | Fixable |",
        "| --- | ---: | ---: | ---: | ---: |",
        ...[...byRule].sort(byProblems).map(([ruleId, counts]) => row(escapeCell(ruleId), counts)),
        ""
    );
    if (totals.fixable > 0) {
        const problems = totals.fixable === 1 ? "1 problem" : `${totals.fixable} problems`;
        lines.push(`${problems} can be fixed with \`textlint --fix\`.`, "");
    }
    return lines.join("\n");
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
            appendFileSync(summaryFile, formatSummary(results, process.env), "utf8");
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            output += `::warning::Could not append the GitHub Actions step summary: ${escapeData(message)}\n`;
        }
    }
    return output;
}

export default formatter;
