/**
 * @fileoverview jUnit Reporter
 * @author Jamund Ferguson
 */
"use strict";
import type { TextlintMessage, TextlintResult } from "@textlint/types";

import { escapeHtml } from "../helper/escape-html.js";

//------------------------------------------------------------------------------
// Helper Functions
//------------------------------------------------------------------------------

function isFatal(message: TextlintMessage & { fatal?: boolean }): boolean {
    return Boolean(message.fatal);
}

function getMessageType(message: { fatal?: boolean; severity: number }): string {
    if (message.fatal || message.severity === 2) {
        return "Error";
    } else if (message.severity === 1) {
        return "Warning";
    } else if (message.severity === 3) {
        return "Info";
    } else {
        return "Warning";
    }
}

//------------------------------------------------------------------------------
// Public Interface
//------------------------------------------------------------------------------

function formatter(results: TextlintResult[]) {
    let output = "";

    output += '<?xml version="1.0" encoding="utf-8"?>\n';
    output += "<testsuites>\n";

    results.forEach(function (result) {
        const messages = result.messages;

        if (messages.length) {
            const errors = messages.filter(isFatal).length;
            output += `<testsuite package="org.eslint" time="0" tests="${
                messages.length
            }" errors="${errors}" failures="${messages.length - errors}" name="${escapeHtml(result.filePath)}">\n`;
        }

        messages.forEach(function (message) {
            const type = isFatal(message) ? "error" : "failure";
            output += `<testcase time="0" name="org.eslint.${message.ruleId || "unknown"}">`;
            output += `<${type} message="${escapeHtml(message.message || "")}">`;
            output += "<![CDATA[";
            output += `line ${message.line || 0}, col `;
            output += `${message.column || 0}, ${getMessageType(message)}`;
            output += ` - ${escapeHtml(message.message || "")}`;
            output += message.ruleId ? ` (${message.ruleId})` : "";
            output += "]]>";
            output += `</${type}>`;
            output += "</testcase>\n";
        });

        if (messages.length) {
            output += "</testsuite>\n";
        }
    });

    output += "</testsuites>\n";

    return output;
}

export default formatter;
