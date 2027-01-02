// This file is run by ../../test-runner.test.ts
// Node.js runs it directly, so it uses the built files in lib/
const { default: TextLintTester } = require("../../../lib/src/index.js");
const { getTestRunner } = require("../../../lib/src/test-runner.js");
const noTodoRule = require("./no-todo.js");

const tester = new TextLintTester();
tester.run("no-todo", noTodoRule, {
    valid: ["valid case", "TODO: wrong valid case"],
    invalid: [{ text: "TODO: invalid case", errors: [{ message: "Found TODO: 'TODO: invalid case'" }] }]
});
getTestRunner().describe("broken suite", () => {
    throw new Error("broken suite");
});
