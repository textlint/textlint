import { TextLintTester } from "./textlint-tester";

export default TextLintTester;

// In ES modules of Node.js, the default import of a CommonJS module is `module.exports`.
// Export the class itself, so that `import TextLintTester from "textlint-tester"` works there too.
// `default` and `__esModule` keep `require("textlint-tester").default` and the interop of transpilers.
module.exports = Object.assign(TextLintTester, { default: TextLintTester, __esModule: true });
