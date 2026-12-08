import fs from "node:fs/promises";
import { statSync } from "node:fs";
import debug0 from "debug";
import path from "node:path";
import { Minimatch } from "minimatch";
import { pathToGlobPattern } from "path-to-glob-pattern";

const debug = debug0("textlint:find-util");
const DEFAULT_IGNORE_NAMES = [".git", "node_modules"];
const DEFAULT_IGNORE_PATTERNS = DEFAULT_IGNORE_NAMES.map((name) => `**/${name}/**`);

/**
 * Convert file paths to glob patterns
 * @param patterns file paths or patterns
 * @param options
 */
export function pathsToGlobPatterns(
    patterns: string[],
    options: { extensions?: string[]; cwd?: string } = {}
): string[] {
    const processPatterns = pathToGlobPattern({
        extensions: options.extensions || [],
        cwd: options.cwd || process.cwd()
    });
    return patterns.map(processPatterns);
}
export type SearchFilesOptions = {
    cwd: string;
    ignoreFilePath?: string;
};

export type SearchFilesNoTargetFileError = {
    type: "SearchFilesNoTargetFileError";
};
export type SearchFilesResultError = SearchFilesNoTargetFileError;
export type SearchFilesResult =
    | {
          ok: true;
          items: string[];
      }
    | {
          ok: false;
          errors: SearchFilesResultError[];
      };
const createIgnorePatterns = async (cwd: string, ignoreFilePath: string): Promise<string[]> => {
    try {
        const normalizeIgnoreFilePath = path.resolve(cwd, ignoreFilePath);
        const ignoreFileContent = await fs.readFile(normalizeIgnoreFilePath, "utf-8");
        return ignoreFileContent.split(/\r?\n/).filter((line: string) => !/^\s*$/.test(line) && !/^\s*#/.test(line));
    } catch (error) {
        // If ignore file doesn't exist, return empty array (for default .textlintignore behavior)
        if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
            debug("ignore file not found: %s", ignoreFilePath);
            return [];
        }
        throw new Error(`Failed to read ignore file: ${ignoreFilePath}`, {
            cause: error
        });
    }
};
const isDirectory = (filePath: string): boolean => {
    try {
        return statSync(filePath).isDirectory();
    } catch {
        return false;
    }
};
const toPosixPath = (filePath: string): string => {
    return path.sep === "/" ? filePath : filePath.split(path.sep).join("/");
};
/**
 * Find the files that match the patterns, including dot files.
 * - A pattern that is the path of a directory finds nothing
 * - A symbolic link is in the results as it is, and the files of a linked directory are found
 *   only when the pattern has the path of the link
 * - With `skipDefaultIgnored`, the directories of DEFAULT_IGNORE_PATTERNS are not read
 * @returns absolute paths with `/` as the separator
 */
const findFiles = async (
    patterns: string[],
    { cwd, skipDefaultIgnored }: { cwd: string; skipDefaultIgnored: boolean }
): Promise<string[]> => {
    const filePatterns = patterns.filter((pattern) => !isDirectory(path.resolve(cwd, pattern)));
    if (filePatterns.length === 0) {
        return [];
    }
    // @secretlint/walker is an ES module
    const { walkSync } = await import("@secretlint/walker");
    return walkSync({
        cwd,
        patterns: filePatterns,
        // These patterns have the meaning of .gitignore: a file or a directory of the name, at any depth
        extraIgnorePatterns: skipDefaultIgnored ? DEFAULT_IGNORE_NAMES.map((name) => `**/${name}`) : [],
        followSymlinks: false,
        listSymlinks: true
    });
};
/**
 * Create a function that tells whether a file is ignored by the ignore patterns.
 * An ignore pattern is a glob pattern of minimatch:
 * - A pattern that is not an absolute path is compared with the path from `cwd`
 * - `dir/**` ignores `dir` too
 * - A leading `!` and a leading `#` are not special
 * @param ignorePatterns
 * @param cwd
 */
const createIgnoreMatcher = (ignorePatterns: string[], cwd: string): ((posixFilePath: string) => boolean) => {
    const relativeMatchers: Minimatch[] = [];
    const absoluteMatchers: Minimatch[] = [];
    for (const ignorePattern of ignorePatterns) {
        const pattern = ignorePattern.replace(/^(?:\.\/)+/, "");
        const matchers = path.isAbsolute(pattern) ? absoluteMatchers : relativeMatchers;
        matchers.push(new Minimatch(pattern, { dot: true, nocomment: true, nonegate: true }));
    }
    const cwdPrefix = `${toPosixPath(cwd)}/`;
    return (posixFilePath) => {
        const relativePath = posixFilePath.startsWith(cwdPrefix)
            ? posixFilePath.slice(cwdPrefix.length)
            : toPosixPath(path.relative(cwd, posixFilePath));
        return (
            relativeMatchers.some((matcher) => matcher.match(relativePath) || matcher.match(`${relativePath}/`)) ||
            absoluteMatchers.some((matcher) => matcher.match(posixFilePath) || matcher.match(`${posixFilePath}/`))
        );
    };
};
/**
 * Search files that match the patterns and are not ignored
 * @param patterns
 * @param options
 */
export const searchFiles = async (patterns: string[], options: SearchFilesOptions): Promise<SearchFilesResult> => {
    const cwd = options.cwd ?? process.cwd();
    // Only add ignore patterns if ignoreFilePath is explicitly provided
    const ignoreFilePatterns = options.ignoreFilePath ? await createIgnorePatterns(cwd, options.ignoreFilePath) : [];

    debug("search patterns: %o", patterns);
    debug("search ignore patterns: %o", [...DEFAULT_IGNORE_PATTERNS, ...ignoreFilePatterns]);
    // A file path is a pattern that matches the file itself
    // TODO: add pathsToGlobPatterns here
    // The search skips the files of DEFAULT_IGNORE_PATTERNS, so only the patterns of the ignore file are left
    const foundFiles = await findFiles(patterns, { cwd, skipDefaultIgnored: true });
    const isIgnored = createIgnoreMatcher(ignoreFilePatterns, cwd);
    const notIgnoredFiles = ignoreFilePatterns.length > 0 ? foundFiles.filter((file) => !isIgnored(file)) : foundFiles;
    // The found paths are normalized, and only the separator differs from the one of the platform
    const files =
        path.sep === "/" ? notIgnoredFiles : notIgnoredFiles.map((filePath) => filePath.split("/").join(path.sep));
    debug("found files: %o", files);
    if (files.length > 0) {
        return {
            ok: true,
            items: files
        };
    }
    // If ignore file is matched and result is empty, it should be ignored
    const filesWithoutIgnoreFiles =
        foundFiles.length > 0 ? foundFiles : await findFiles(patterns, { cwd, skipDefaultIgnored: false });
    if (filesWithoutIgnoreFiles.length !== 0) {
        debug("all files are ignored by ignore files. ignored files: %o", filesWithoutIgnoreFiles);
        return {
            ok: true,
            items: []
        };
    }
    // Not found target file
    debug("Not found target file");
    return {
        ok: false,
        errors: [
            {
                type: "SearchFilesNoTargetFileError"
            }
        ]
    };
};

export type ScanFilePathNoExistFilePathError = {
    type: "ScanFilePathNoExistFilePathError";
    filePath: string;
};
export type ScanFilePathResultError = ScanFilePathNoExistFilePathError | SearchFilesResultError;
export type ScanFilePathResult =
    | {
          // Found target file
          status: "ok";
      }
    | {
          // Found target file but it is ignored by ignore file
          status: "ignored";
      }
    | {
          // Not found target file
          status: "error";
          errors: ScanFilePathResultError[];
      };
/**
 * Scan file path and return the file is target or not
 * @param filePath
 * @param options
 */
export const scanFilePath = async (filePath: string, options: SearchFilesOptions): Promise<ScanFilePathResult> => {
    const exists = await fs.stat(filePath).catch(() => null);
    if (!exists) {
        return {
            status: "error",
            errors: [
                {
                    type: "ScanFilePathNoExistFilePathError",
                    filePath
                }
            ]
        };
    }
    const searchResult = await searchFiles([filePath], options);
    if (!searchResult.ok) {
        return {
            status: "error",
            errors: searchResult.errors
        };
    }
    if (searchResult.items.length === 0) {
        return {
            status: "ignored"
        };
    }
    return {
        status: "ok"
    };
};
