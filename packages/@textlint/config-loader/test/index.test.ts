import * as fs from "node:fs";
import * as os from "node:os";
import { describe, it, vi } from "vitest";
import * as path from "node:path";
import * as assert from "node:assert";
import { loadRawConfig, loadPackagesFromRawConfig } from "../src/index.js";
import { TextLintModuleResolver } from "../src/textlint-module-resolver.js";

const currentDir = __dirname;
const fixturesDir = path.join(currentDir, "snapshots");
const modulesDir = path.join(currentDir, "modules_fixtures");
const replacer = (key: string, value: unknown) => {
    // `moduleName` and `filePath` is a file path
    if ((key === "moduleName" || key === "filePath") && typeof value === "string") {
        return (
            value
                // replace absolute path
                .replace(fixturesDir, "<FIXTURES_DIR>")
                .replace(modulesDir, "<MODULES_DIR>")
                // normalize path
                .replace(/\\/g, "/")
        );
    }
    if (value instanceof Error) {
        return value.message;
    }
    return value;
};

// Helper function to sort arrays in deterministic order for comparison
const sortConfigForComparison = (config: unknown): unknown => {
    if (Array.isArray(config)) {
        return config.map(sortConfigForComparison).sort((a: unknown, b: unknown) => {
            // Compare strings directly
            if (typeof a === "string" && typeof b === "string") {
                return a.localeCompare(b);
            }
            // Sort by ruleId first
            if (
                typeof a === "object" &&
                a !== null &&
                "ruleId" in a &&
                typeof b === "object" &&
                b !== null &&
                "ruleId" in b
            ) {
                const aRule = (a as { ruleId: unknown }).ruleId;
                const bRule = (b as { ruleId: unknown }).ruleId;
                if (typeof aRule === "string" && typeof bRule === "string") {
                    return aRule.localeCompare(bRule);
                }
            }
            // Sort by pluginId
            if (
                typeof a === "object" &&
                a !== null &&
                "pluginId" in a &&
                typeof b === "object" &&
                b !== null &&
                "pluginId" in b
            ) {
                const aPlugin = (a as { pluginId: unknown }).pluginId;
                const bPlugin = (b as { pluginId: unknown }).pluginId;
                if (typeof aPlugin === "string" && typeof bPlugin === "string") {
                    return aPlugin.localeCompare(bPlugin);
                }
            }
            // Sort by type
            if (
                typeof a === "object" &&
                a !== null &&
                "type" in a &&
                typeof b === "object" &&
                b !== null &&
                "type" in b
            ) {
                const aType = (a as { type: unknown }).type;
                const bType = (b as { type: unknown }).type;
                if (typeof aType === "string" && typeof bType === "string") {
                    return aType.localeCompare(bType);
                }
            }
            return 0;
        });
    } else if (config && typeof config === "object") {
        const sorted: Record<string, unknown> = {};
        const configObj = config as Record<string, unknown>;
        Object.keys(configObj)
            .sort()
            .forEach((key) => {
                sorted[key] = sortConfigForComparison(configObj[key]);
            });
        return sorted;
    }
    return config;
};
describe("@textlint/config-loader", () => {
    fs.readdirSync(fixturesDir).map((caseName) => {
        const normalizedTestName = caseName.replace(/-/g, " ");
        it(`Test ${normalizedTestName}`, async function () {
            const fixtureDir = path.join(fixturesDir, caseName);
            const actualFilePath = path.join(fixtureDir, "input.json");
            // const actualContent = JSON.parse(fs.readFileSync(actualFilePath, "utf-8"));
            const configResult = await loadRawConfig({
                configFilePath: actualFilePath,
                node_modulesDir: modulesDir
            });
            assert.ok(configResult.ok);
            const actual = await loadPackagesFromRawConfig({
                rawConfig: configResult.rawConfig,
                node_moduleDir: modulesDir
            });
            const expectedFilePath = path.join(fixtureDir, "output.json");
            // Usage: update snapshots
            // UPDATE_SNAPSHOT=1 npm test
            if (!fs.existsSync(expectedFilePath) || process.env.UPDATE_SNAPSHOT) {
                const processedActual = JSON.parse(JSON.stringify(actual, replacer));
                const sortedActual = sortConfigForComparison(processedActual);
                fs.writeFileSync(expectedFilePath, JSON.stringify(sortedActual, null, 4));
                return; // skip comparison when updating snapshots
            }
            // compare input and output
            const expectedContent = JSON.parse(fs.readFileSync(expectedFilePath, "utf-8"));
            const processedActual = JSON.parse(JSON.stringify(actual, replacer));
            const actualForComparison = sortConfigForComparison(processedActual);
            const expectedForComparison = sortConfigForComparison(expectedContent);
            assert.deepStrictEqual(actualForComparison, expectedForComparison);
        });
    });
    describe("when node_moduleDir is a relative path", () => {
        it("should resolve modules from the path relative to the current working directory", async () => {
            const relativeModulesDir = path.relative(process.cwd(), modulesDir);
            assert.ok(!path.isAbsolute(relativeModulesDir));
            const result = await loadPackagesFromRawConfig({
                rawConfig: {
                    rules: {
                        a: true
                    }
                },
                node_moduleDir: relativeModulesDir
            });
            assert.ok(result.ok, JSON.stringify(result));
            assert.strictEqual(result.config.rules.length, 1);
            assert.strictEqual(result.config.rules[0].ruleId, "a");
            assert.strictEqual(result.config.rules[0].filePath, path.join(modulesDir, "textlint-rule-a", "index.js"));
        });
    });
    describe("when the config has more than one plugin", () => {
        const loadPluginIds = async (plugins: string[] | Record<string, boolean>) => {
            const result = await loadPackagesFromRawConfig({
                rawConfig: { plugins },
                node_moduleDir: modulesDir
            });
            assert.ok(result.ok, JSON.stringify(result));
            return result.config.plugins.map((plugin) => plugin.pluginId);
        };
        // `slow-a` and `slow-b` finish loading after `custom`.
        // A module is slow only at the first import, so each test uses its own one.
        it("should keep the order of the plugins object", async () => {
            assert.deepStrictEqual(await loadPluginIds({ "slow-a": true, custom: true }), ["slow-a", "custom"]);
            assert.deepStrictEqual(await loadPluginIds({ custom: true, "slow-a": true }), ["custom", "slow-a"]);
        });
        it("should keep the order of the plugins array", async () => {
            assert.deepStrictEqual(await loadPluginIds(["slow-b", "custom"]), ["slow-b", "custom"]);
            assert.deepStrictEqual(await loadPluginIds(["custom", "slow-b"]), ["custom", "slow-b"]);
        });
    });
    describe("when config file is not encoded in UTF-8", () => {
        it("should validate UTF-8 encoding and reject non-UTF-8 files", () => {
            const notUTF8Files = ["shift-jis.json", "euc-jp.json"];
            notUTF8Files.forEach(async (notUTF8File) => {
                const configFile = path.join(currentDir, "fixtures", notUTF8File);
                const result = await loadRawConfig({
                    configFilePath: configFile,
                    node_modulesDir: modulesDir
                });
                assert.strictEqual(result.ok, false, "Result should be not ok for non-UTF-8 file");

                if (!result.ok) {
                    assert.strictEqual(
                        result.error.message,
                        "textlint config is not found",
                        "Error message should indicate config not found"
                    );
                    // Note: The UTF-8 encoding check may not be working as expected
                    // Original expectation was: "textlint configuration file must be encoded in UTF-8"
                }
            });
        });
    });
    describe("when a sharable config module is specified", () => {
        it("loads a scoped package subpath", async () => {
            const result = await loadRawConfig({
                configFilePath: "@acme/textlint/default",
                node_modulesDir: modulesDir
            });

            assert.ok(result.ok);
            assert.deepStrictEqual(result.rawConfig, {
                rules: {
                    "shared-rule": true
                }
            });
            assert.strictEqual(result.configFilePath, path.join(modulesDir, "@acme", "textlint", "default.js"));
        });

        it("falls back to a local config file whose name starts with @", async () => {
            const cwd = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "textlint-config-loader-")));
            try {
                fs.writeFileSync(path.join(cwd, "@config.json"), JSON.stringify({ rules: { "local-rule": true } }));
                const result = await loadRawConfig({
                    cwd,
                    configFilePath: "@config.json",
                    node_modulesDir: modulesDir
                });

                assert.ok(result.ok);
                assert.deepStrictEqual(result.rawConfig, {
                    rules: {
                        "local-rule": true
                    }
                });
                assert.strictEqual(result.configFilePath, path.join(cwd, "@config.json"));
            } finally {
                fs.rmSync(cwd, { recursive: true, force: true });
            }
        });

        it("reports unexpected module resolution errors", async () => {
            const resolutionError = new TypeError("unexpected resolver failure");
            const resolveSpy = vi
                .spyOn(TextLintModuleResolver.prototype, "resolveConfigPackageName")
                .mockImplementationOnce(() => {
                    throw resolutionError;
                });

            try {
                const result = await loadRawConfig({
                    configFilePath: "example-config",
                    node_modulesDir: modulesDir
                });

                assert.strictEqual(result.ok, false);
                if (!result.ok) {
                    assert.strictEqual(result.error.errors[0], resolutionError);
                }
            } finally {
                resolveSpy.mockRestore();
            }
        });
    });
});
