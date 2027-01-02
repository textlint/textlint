// This file is run by ../../test-runner.test.ts
const { test } = require("node:test");
const { default: TextLintTester } = require("../../../lib/src/index.js");
const { default: noTodoRule } = require("../rule/no-todo.ts");

const tester = new TextLintTester();
test("no-todo", () => {
    tester.run("first", noTodoRule, { valid: ["first valid case"] });
    tester.run("second", noTodoRule, { valid: ["second valid case", "TODO: wrong valid case"] });
});
