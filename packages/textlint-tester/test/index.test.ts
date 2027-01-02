import * as assert from "node:assert";
import { createRequire } from "node:module";
import { it } from "node:test";
import TextLintTester from "../src/index";
import { TextLintTester as TextLintTesterClass } from "../src/textlint-tester";

it("should export the class for transpiled code, CommonJS, and ES modules of Node.js", () => {
    const moduleExports = createRequire(__filename)("../src/index");
    assert.strictEqual(TextLintTester, TextLintTesterClass);
    assert.strictEqual(moduleExports.default, TextLintTesterClass);
    // `import TextLintTester from "textlint-tester"` in an ES module returns `module.exports`
    assert.strictEqual(moduleExports, TextLintTesterClass);
});
