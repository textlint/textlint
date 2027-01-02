import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "vitest";
import { collectPackageVersions } from "../../src/util/package-versions.js";

type PackageFixtures = {
    tmpDir: string;
    /** Write a package, and return the path of its module file */
    writePackage: (directory: string, packageJson: object) => string;
};
const it = test.extend<PackageFixtures>({
    tmpDir: async ({ onTestFinished }, use) => {
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "textlint-package-versions-"));
        onTestFinished(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
        await use(tmpDir);
    },
    writePackage: async ({ tmpDir }, use) => {
        await use((directory, packageJson) => {
            const packageDir = path.join(tmpDir, directory);
            fs.mkdirSync(packageDir, { recursive: true });
            fs.writeFileSync(path.join(packageDir, "package.json"), JSON.stringify(packageJson));
            const filePath = path.join(packageDir, "index.js");
            fs.writeFileSync(filePath, "");
            return filePath;
        });
    }
});

describe("package-versions", () => {
    it("should return the version of each package once", ({ writePackage }) => {
        const b = writePackage("node_modules/b", { name: "b", version: "2.0.0" });
        const a = writePackage("node_modules/a", { name: "a", version: "1.0.0" });
        assert.deepStrictEqual(collectPackageVersions([{ filePath: a }, { filePath: b }, { filePath: a }]), [
            "a@1.0.0",
            "b@2.0.0"
        ]);
    });
    it("should skip a nested package.json without a version", ({ writePackage }) => {
        writePackage("node_modules/a", { name: "a", version: "1.0.0" });
        const filePath = writePackage("node_modules/a/lib", { type: "commonjs" });
        assert.deepStrictEqual(collectPackageVersions([{ filePath }]), ["a@1.0.0"]);
    });
    it("should ignore a module without a file path", () => {
        assert.deepStrictEqual(collectPackageVersions([{ ruleId: "rule" }]), []);
    });
    it("should ignore a file that is not in a package", ({ tmpDir }) => {
        assert.deepStrictEqual(collectPackageVersions([{ filePath: path.join(tmpDir, "rule.js") }]), []);
    });
});
