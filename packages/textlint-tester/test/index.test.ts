import * as assert from "node:assert";
import { createRequire } from "node:module";
import { it } from "node:test";
import TextLintTester from "../lib/src/index.js";
import { TextLintTester as TextLintTesterClass } from "../lib/src/textlint-tester.js";

it("should export the class for transpiled code, CommonJS, and ES modules of Node.js", () => {
    const moduleExports = createRequire(import.meta.filename)("../lib/src/index.js");
    assert.strictEqual(TextLintTester, TextLintTesterClass);
    assert.strictEqual(moduleExports.default, TextLintTesterClass);
    // `import TextLintTester from "textlint-tester"` in an ES module returns `module.exports`
    assert.strictEqual(moduleExports, TextLintTesterClass);
});
