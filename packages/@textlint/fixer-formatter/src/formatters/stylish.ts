"use strict";
import type { TextlintFixResult } from "@textlint/types";

import { styleText, stripVTControlCharacters as stripAnsi } from "node:util";
import { alignColumns } from "../helper/align-columns.js";

/**
 * Create a function that returns the same text as `styleText(format, text)`.
 * `styleText` checks the output stream on every call. The created function checks it once,
 * and puts the text between the codes that `styleText` puts around a text.
 * A text that has an escape sequence is passed to `styleText`, because it may treat the sequences in the text.
 */
function createStyler(format: Parameters<typeof styleText>[0]): (text: string) => string {
    const placeholder = "\u0000";
    const parts = styleText(format, placeholder).split(placeholder);
    if (parts.length !== 2) {
        return (text) => styleText(format, text);
    }
    const [open, close] = parts;
    return (text) => (text.includes("\u001b") ? styleText(format, text) : open + text + close);
}

/**
 * Given a word and a count, append an s if count is not one.
 * @param {string} word A word in its singular form.
 * @param {number} count A number controlling whether word should be pluralized.
 * @returns {string} The original word with an s on the end if count is not one.
 */
function pluralize(word: string, count: number): string {
    return count === 1 ? word : `${word}s`;
}

export default function (results: TextlintFixResult[], options: { color?: boolean }) {
    // default: true
    const useColor = options.color !== undefined ? options.color : true;
    let output = "\n";
    let totalFixed = 0;
    let errors = 0;
    let warnings = 0;
    let infos = 0;
    const summaryColor = "yellow";
    const greenColor = "green";
    // `styleText` checks the output stream on every call,
    // so the texts that are the same for all messages are styled once
    const fixedIconText = styleText([greenColor, "bold"], "\u2714 ");
    const gray = createStyler("gray");

    results.forEach(function (result) {
        if (!result.applyingMessages || !result.remainingMessages) {
            return;
        }
        const messages = result.applyingMessages;
        // still error count
        const remainingMessages = result.remainingMessages;

        // Count remaining messages by severity
        remainingMessages.forEach(function (message) {
            const fatal = (message as { fatal?: boolean }).fatal;
            if (fatal || message.severity === 2) {
                errors++;
            } else if (message.severity === 1) {
                warnings++;
            } else if (message.severity === 3) {
                infos++;
            }
        });

        if (messages.length === 0) {
            return;
        }
        output += `${styleText("underline", result.filePath)}\n`;

        output += `${alignColumns(
            messages.map(function (message) {
                // fixable
                totalFixed++;

                return [
                    "",
                    message.line || 0,
                    message.column || 0,
                    fixedIconText,
                    message.message.replace(/\.$/, ""),
                    gray(message.ruleId || "")
                ];
            }),
            ["", "r", "l"]
        )
            .split("\n")
            .map(function (el: string) {
                return el.replace(/(\d+)\s+(\d+)/, function (_m, p1, p2) {
                    return gray(`${p1}:${p2}`);
                });
            })
            .join("\n")}\n\n`;
    });

    if (totalFixed > 0) {
        output += styleText(
            [greenColor, "bold"],
            [
                // http://www.fileformat.info/info/unicode/char/2714/index.htm
                "\u2714 Fixed ",
                totalFixed,
                pluralize(" problem", totalFixed),
                "\n"
            ].join("")
        );
    }

    const totalRemaining = errors + warnings + infos;
    if (totalRemaining > 0) {
        const summaryParts = [
            `${errors} ${pluralize("error", errors)}`,
            `${warnings} ${pluralize("warning", warnings)}`,
            `${infos} ${pluralize("info", infos)}`
        ];
        output += styleText(
            [summaryColor, "bold"],
            [
                // http://www.fileformat.info/info/unicode/char/2716/index.htm
                "\u2716 Remaining ",
                summaryParts.join(", "),
                "\n"
            ].join("")
        );
    }

    const finalOutput = totalFixed > 0 ? output : "";
    if (!useColor) {
        return stripAnsi(finalOutput);
    }
    return finalOutput;
}
