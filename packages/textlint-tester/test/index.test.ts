import * as assert from "node:assert";
import { createRequire } from "node:module";
import { it } from "vitest";

it("should export the class for transpiled code, CommonJS, and ES modules of Node.js", () => {
    // Node.js loads the built files in lib/ as users do
    const require = createRequire(import.meta.url);
    const moduleExports = require("../lib/src/index.js");
    const { TextLintTester } = require("../lib/src/textlint-tester.js");
    // `import TextLintTester from "textlint-tester"` in an ES module returns `module.exports`
    assert.strictEqual(moduleExports, TextLintTester);
    assert.strictEqual(moduleExports.default, TextLintTester);
});
