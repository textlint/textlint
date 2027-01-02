import * as nodeTest from "node:test";

export type DefineTest = (name: string, method: () => unknown) => unknown;
export type TestRunner = {
    describe: DefineTest;
    it: DefineTest;
};

/**
 * Return true if the process runs tests of `node --test`.
 * `node --test` sets `NODE_TEST_CONTEXT` for the process of each test file.
 * With `--test-isolation=none`, all test files run in the process that has the `--test` flag.
 */
const isNodeTestProcess = (): boolean =>
    process.env.NODE_TEST_CONTEXT !== undefined || process.execArgv.includes("--test");

const nodeTestRunner: TestRunner = {
    describe(name, method) {
        return nodeTest.describe(name, () => {
            try {
                method();
            } catch (error) {
                // Node.js 22 and 24 exit with 0 when the body of `describe` throws an error, so report it as a failed test
                // `--test-name-pattern` can filter out this test, so set the exit code too
                process.exitCode = 1;
                nodeTest.it("should define tests", () => {
                    throw error;
                });
            }
        });
    },
    it(name, method) {
        return nodeTest.it(name, async () => {
            await method();
        });
    }
};

const runImmediately: DefineTest = (_name, method) => method();

/**
 * Return the functions that define tests.
 * 1. Global `describe` and `it`, such as the ones of Mocha
 * 2. `node:test` in `node --test`
 * 3. Otherwise, run the tests immediately
 */
export const getTestRunner = (): TestRunner => {
    const { describe, it } = globalThis as { describe?: unknown; it?: unknown };
    const fallback = isNodeTestProcess() ? nodeTestRunner : { describe: runImmediately, it: runImmediately };
    return {
        describe: typeof describe === "function" ? (describe as DefineTest) : fallback.describe,
        it: typeof it === "function" ? (it as DefineTest) : fallback.it
    };
};
