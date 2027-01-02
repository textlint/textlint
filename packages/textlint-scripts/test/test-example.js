const { test } = require("node:test");
const path = require("path");
const fs = require("node:fs");
const { execSync } = require("child_process");

const exampleDir = path.join(__dirname, "../examples/example");
const exampleTsDir = path.join(__dirname, "../examples/example-ts");
const exampleDynamicImport = path.join(__dirname, "../examples/example-dynamic-import");
const examples = [exampleDir, exampleTsDir, exampleDynamicImport];

// The examples run their own test runner, so that they must not take over the context of `node --test`
const { NODE_TEST_CONTEXT: _, ...env } = process.env;
const exec = (command, { cwd }) => {
    // eslint-disable-next-line no-console
    console.log(`$ ${command}`);
    execSync(command, { cwd, env, stdio: "inherit" });
};

for (const example of examples) {
    test(`init-readme, build, and test of ${path.basename(example)}`, () => {
        fs.rmSync(path.join(example, "README.md"), { force: true });
        exec("npm run init-readme", { cwd: example });
        exec("npm run build", { cwd: example });
        exec("npm test", { cwd: example });
    });
}

// `textlint-scripts test` requires babel-register.
// Adding register-ts (e.g. via `.mocharc.*` for IDE) must not install a second `.ts` hook.
// https://github.com/textlint/textlint/issues/781
test("textlint-scripts test with register-ts", () => {
    exec("npm test -- --require textlint-scripts/register-ts", { cwd: exampleTsDir });
});

// Reverse order: ts-node first, then Babel (e.g. running `mocha` directly from an IDE)
// Run the mocha of textlint-scripts with node instead of `npx mocha`.
// On Windows with Node.js 24.24, `npx mocha` in the example directory resolves `examples\mocha\bin\mocha.js`, which does not exist.
test("mocha with register-ts and register", () => {
    const mochaBin = require.resolve("mocha/bin/mocha.js");
    exec(
        `"${process.execPath}" "${mochaBin}" --require textlint-scripts/register-ts --require textlint-scripts/register "test/**/*.ts"`,
        { cwd: exampleTsDir }
    );
});
