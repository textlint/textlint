// LICENSE : MIT
"use strict";
import type { TextlintRuleOptions, TextlintRuleSeverityLevel } from "@textlint/types";
import { TextlintRuleSeverityLevelKeys } from "../context/TextlintRuleSeverityLevelKeys.js";

const isSeverityLevelValue = (type: unknown): type is TextlintRuleSeverityLevel => {
    if (type === undefined) {
        throw new Error(`Please set following value to severity:
"rule-key": {
    "severity": "<warning|error>"
}`);
    }
    return true;
};

/**
 * get severity level that is written in ruleConfig.
 * return undefined if ruleConfig does not decide the severity.
 * @param {Object|boolean|undefined} ruleConfig
 * @returns {number|undefined}
 */
export function getConfiguredSeverity(ruleConfig?: TextlintRuleOptions): TextlintRuleSeverityLevel | undefined {
    if (ruleConfig === undefined) {
        return undefined;
    }
    // rule:<true|false>
    if (typeof ruleConfig === "boolean") {
        return ruleConfig ? undefined : TextlintRuleSeverityLevelKeys.none;
    }
    if (ruleConfig.severity) {
        const severityValue = TextlintRuleSeverityLevelKeys[ruleConfig.severity];
        if (!isSeverityLevelValue(severityValue)) {
            throw new Error(`Please set following value to severity:
"rule-key": {
    "severity": "<info|warning|error>"
}`);
        }
        return severityValue;
    }
    return undefined;
}

/**
 * get severity level from ruleConfig.
 * @param {Object|boolean|undefined} ruleConfig
 * @returns {number}
 */
export function getSeverity(ruleConfig?: TextlintRuleOptions): TextlintRuleSeverityLevel {
    return getConfiguredSeverity(ruleConfig) ?? TextlintRuleSeverityLevelKeys.error;
}
