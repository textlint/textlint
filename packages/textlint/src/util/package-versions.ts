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
 * Return sorted versions of the packages that have the module files, such as `textlint-rule-example@1.0.0`.
 * It does not look at the dependencies of the packages, because reading all of them is slow with many rules.
 * A package that is not found is ignored.
 */
export const collectPackageVersions = (moduleFilePaths: string[]): string[] => {
    const directories = new Set(
        moduleFilePaths
            .filter((filePath) => fs.existsSync(filePath))
            .map((filePath) => path.dirname(fs.realpathSync(filePath)))
    );
    const versions = Array.from(directories).flatMap((directory) => findPackageVersion(directory) ?? []);
    return Array.from(new Set(versions)).sort();
};
