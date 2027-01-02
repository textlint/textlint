import fs from "node:fs";
import path from "node:path";

type PackageInfo = {
    name: string;
    version: string;
    dependencies: string[];
};

const readPackageInfo = (directory: string): PackageInfo | undefined => {
    try {
        const { name, version, dependencies } = JSON.parse(
            fs.readFileSync(path.join(directory, "package.json"), "utf-8")
        );
        // Some packages have nested package.json files without a version, such as `{ "type": "commonjs" }`
        if (!name || !version) {
            return undefined;
        }
        return { name, version, dependencies: Object.keys(dependencies ?? {}) };
    } catch {
        return undefined;
    }
};

/**
 * Walk from `directory` toward the root directory, and return the first package that `find` returns.
 */
const findUp = (
    directory: string,
    find: (directory: string) => PackageInfo | undefined
): { directory: string; info: PackageInfo } | undefined => {
    const info = find(directory);
    if (info) {
        return { directory, info };
    }
    const parentDirectory = path.dirname(directory);
    return parentDirectory === directory ? undefined : findUp(parentDirectory, find);
};

/**
 * Return sorted `name@version` of the packages that have the module files, and of their direct dependencies.
 * A preset usually has its rules as dependencies, and the rules can be updated without an update of the preset.
 * A package that is not found is ignored.
 */
export const collectPackageVersions = (moduleFilePaths: string[]): string[] => {
    const versions = new Set<string>();
    const directories = new Set(
        moduleFilePaths
            .filter((filePath) => fs.existsSync(filePath))
            .map((filePath) => path.dirname(fs.realpathSync(filePath)))
    );
    for (const moduleDirectory of directories) {
        const found = findUp(moduleDirectory, readPackageInfo);
        if (!found) {
            continue;
        }
        versions.add(`${found.info.name}@${found.info.version}`);
        for (const dependency of found.info.dependencies) {
            const foundDependency = findUp(found.directory, (directory) =>
                readPackageInfo(path.join(directory, "node_modules", dependency))
            );
            if (foundDependency) {
                versions.add(`${foundDependency.info.name}@${foundDependency.info.version}`);
            }
        }
    }
    return Array.from(versions).sort();
};
