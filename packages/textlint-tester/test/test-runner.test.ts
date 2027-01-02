import * as assert from "node:assert";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, it } from "node:test";
import { getTestRunner } from "../lib/src/test-runner.js";

const runFixture = (nodeOptions: string[], fixture = "rule-test.cjs") => {
    const { NODE_TEST_CONTEXT: _, ...env } = process.env;
    return spawnSync(
        process.execPath,
        [...nodeOptions, path.join(import.meta.dirname, "fixtures/node-test", fixture)],
        {
            encoding: "utf-8",
            env
        }
    );
};

describe("test-runner", () => {
    for (const isolation of ["process", "none"]) {
        it(`should report each case in node --test (isolation: ${isolation})`, () => {
            const { status, stdout } = runFixture([
                "--test",
                "--test-reporter=tap",
                `--experimental-test-isolation=${isolation}`
            ]);
            assert.strictEqual(status, 1, stdout);
            assert.match(stdout, /^ +ok \d+ - TODO: invalid case$/m);
            assert.match(stdout, /^ +ok \d+ - valid case$/m);
            assert.match(stdout, /^ +not ok \d+ - TODO: wrong valid case$/m);
            assert.match(stdout, /^ +not ok \d+ - should define tests$/m);
        });
    }
    it("should fail for a broken suite when --test-name-pattern matches only another test", () => {
        const { status, stdout } = runFixture(["--test", "--test-reporter=tap", "--test-name-pattern=^valid case$"]);
        assert.match(stdout, /^ +ok \d+ - valid case$/m);
        assert.strictEqual(status, 1, stdout);
    });
    it("should report each case when run() is called in test() of node:test", () => {
        const { status, stdout } = runFixture(["--test", "--test-reporter=tap"], "run-in-test.cjs");
        assert.strictEqual(status, 1, stdout);
        assert.match(stdout, /^ +ok \d+ - first valid case$/m);
        assert.match(stdout, /^ +ok \d+ - second valid case$/m);
        assert.match(stdout, /^ +not ok \d+ - TODO: wrong valid case$/m);
        assert.match(stdout, /^# cancelled 0$/m);
    });
    it("should fail without a test runner", () => {
        const { status } = runFixture([]);
        assert.notStrictEqual(status, 0);
    });
    it("should prefer the global functions", () => {
        const globals = globalThis as { describe?: unknown; it?: unknown };
        const describe = () => {};
        const it = () => {};
        Object.assign(globals, { describe, it });
        try {
            assert.deepStrictEqual(getTestRunner(), { describe, it });
        } finally {
            delete globals.describe;
            delete globals.it;
        }
    });
});
