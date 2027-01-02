module.exports = function (context) {
    const { Syntax, RuleError, getSource, report } = context;
    return {
        [Syntax.Str](node) {
            const text = getSource(node);
            if (text.includes("TODO:")) {
                report(node, new RuleError(`Found TODO: '${text}'`));
            }
        }
    };
};
