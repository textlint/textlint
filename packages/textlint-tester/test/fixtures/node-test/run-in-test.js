// This file is run by ../../test-runner.test.ts
// Node.js runs it directly, so it uses the built files in lib/
const { test } = require("node:test");
const { default: TextLintTester } = require("../../../lib/src/index.js");
const noTodoRule = require("./no-todo.js");

const tester = new TextLintTester();
void test("no-todo", () => {
    tester.run("first", noTodoRule, { valid: ["first valid case"] });
    tester.run("second", noTodoRule, { valid: ["second valid case", "TODO: wrong valid case"] });
});
