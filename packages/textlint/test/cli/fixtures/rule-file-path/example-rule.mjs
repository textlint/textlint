// LICENSE : MIT
// A rule file that is loaded by a file path: `textlint --rule ./path/to/example-rule.mjs`
/**
 * @param {import("@textlint/types").TextlintRuleContext} context
 */
export default function (context) {
    const { Syntax, report, RuleError } = context;
    return {
        [Syntax.Str](node) {
            report(node, new RuleError("found error message by rule file path"));
        }
    };
}
