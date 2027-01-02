// This file is run by ../../test-runner.test.ts
require("ts-node/register");
const { test } = require("node:test");
const { default: TextLintTester } = require("../../../src/index.ts");
const { default: noTodoRule } = require("../rule/no-todo.ts");

const tester = new TextLintTester();
test("no-todo", () => {
    tester.run("first", noTodoRule, { valid: ["first valid case"] });
    tester.run("second", noTodoRule, { valid: ["second valid case", "TODO: wrong valid case"] });
});
