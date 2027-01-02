import fs from "node:fs";
import path from "node:path";

/**
 * Return `name@version` of the closest package that has the directory.
 */
const findPackageVersion = (directory: string): string | undefined => {
    const packageJsonPath = path.join(directory, "package.json");
    if (fs.existsSync(packageJsonPath)) {
        try {
            const { name, version } = JSON.parse(fs.readFileSync(packageJsonPath, "utf-8"));
            // Some packages have nested package.json files without a version, such as `{ "type": "commonjs" }`
            if (name && version) {
                return `${name}@${version}`;
            }
        } catch {
            // ignore a broken package.json, and look at the parent directory
        }
    }
    const parentDirectory = path.dirname(directory);
    return parentDirectory === directory ? undefined : findPackageVersion(parentDirectory);
};

/**
 * Return the versions of the packages of rules, filter rules, and plugins, such as `textlint-rule-example@1.0.0`.
 * `@textlint/config-loader` adds `filePath` to the modules that it loads. A module without it is ignored.
 * It does not look at the dependencies of the packages, because reading all of them is slow with many rules.
 */
export const collectPackageVersions = (modules: object[]): string[] => {
    const versions: string[] = [];
    // All rules in a preset have the same file path
    const checkedDirectories = new Set<string>();
    for (const module of modules) {
        if (!("filePath" in module) || typeof module.filePath !== "string") {
            continue;
        }
        const directory = path.dirname(module.filePath);
        if (checkedDirectories.has(directory)) {
            continue;
        }
        checkedDirectories.add(directory);
        const version = findPackageVersion(directory);
        if (version) {
            versions.push(version);
        }
    }
    return versions;
};
