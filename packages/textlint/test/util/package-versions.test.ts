import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "vitest";
import { collectPackageVersions } from "../../src/util/package-versions.js";

describe("package-versions", () => {
    let tmpDir: string;
    const writePackage = (directory: string, packageJson: object): string => {
        const packageDir = path.join(tmpDir, directory);
        fs.mkdirSync(packageDir, { recursive: true });
        fs.writeFileSync(path.join(packageDir, "package.json"), JSON.stringify(packageJson));
        const filePath = path.join(packageDir, "index.js");
        fs.writeFileSync(filePath, "");
        return filePath;
    };
    beforeEach(() => {
        tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "textlint-package-versions-"));
    });
    afterEach(() => {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it("should return the versions of the packages in a stable order", () => {
        const b = writePackage("node_modules/b", { name: "b", version: "2.0.0" });
        const a = writePackage("node_modules/a", { name: "a", version: "1.0.0" });
        assert.deepStrictEqual(collectPackageVersions([b, a, b]), ["a@1.0.0", "b@2.0.0"]);
    });
    it("should skip a nested package.json without a version", () => {
        writePackage("node_modules/a", { name: "a", version: "1.0.0" });
        const filePath = writePackage("node_modules/a/lib", { type: "commonjs" });
        assert.deepStrictEqual(collectPackageVersions([filePath]), ["a@1.0.0"]);
    });
    it("should include the direct dependencies, and prefer the closest one", () => {
        const preset = writePackage("node_modules/preset", {
            name: "preset",
            version: "1.0.0",
            dependencies: { "@scope/rule": "^1.0.0", nested: "^2.0.0", missing: "^1.0.0" }
        });
        writePackage("node_modules/@scope/rule", { name: "@scope/rule", version: "1.1.0" });
        writePackage("node_modules/nested", { name: "nested", version: "1.0.0" });
        writePackage("node_modules/preset/node_modules/nested", { name: "nested", version: "2.0.0" });
        assert.deepStrictEqual(collectPackageVersions([preset]), ["@scope/rule@1.1.0", "nested@2.0.0", "preset@1.0.0"]);
    });
    it("should ignore a file that does not exist", () => {
        assert.deepStrictEqual(collectPackageVersions([path.join(tmpDir, "not-found.js")]), []);
    });
});
