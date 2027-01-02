// This file is run by ../../test-runner.test.ts
require("ts-node/register");
const { default: TextLintTester } = require("../../../src/index.ts");
const { getTestRunner } = require("../../../src/test-runner.ts");
const { default: noTodoRule } = require("../rule/no-todo.ts");

const tester = new TextLintTester();
tester.run("no-todo", noTodoRule, {
    valid: ["valid case", "TODO: wrong valid case"],
    invalid: [{ text: "TODO: invalid case", errors: [{ message: "Found TODO: 'TODO: invalid case'" }] }]
});
getTestRunner().describe("broken suite", () => {
    throw new Error("broken suite");
});
