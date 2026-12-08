import fs from "node:fs/promises";
import { existsSync, readdirSync, statSync } from "node:fs";
import debug0 from "debug";
import path from "node:path";
import { braceExpand, Minimatch, unescape } from "minimatch";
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
const toPosixPath = (filePath: string): string => {
    return path.sep === "/" ? filePath : filePath.split(path.sep).join("/");
};
// glob matched patterns and ignore patterns with these options of minimatch: dot files match `*` and `**`,
// and a leading `!` and a leading `#` are not special
const MINIMATCH_OPTIONS = { dot: true, nocomment: true, nonegate: true } as const;
type PathMatcher = (posixPath: string) => boolean;
/**
 * Create a function that tells whether a path matches a pattern
 */
const createPathMatcher = (pattern: string): PathMatcher => {
    const minimatch = new Minimatch(pattern, MINIMATCH_OPTIONS);
    return (posixPath) => minimatch.match(posixPath);
};
// A pattern without these characters is a path
const GLOB_CHARACTERS = /[*?[\]{}()!+@\\]/;
const hasGlobSyntax = (pattern: string): boolean => {
    return (
        GLOB_CHARACTERS.test(pattern) &&
        new Minimatch(pattern, { ...MINIMATCH_OPTIONS, magicalBraces: true }).hasMagic()
    );
};
type SearchTargets = {
    // Absolute paths that patterns without glob syntax point to
    paths: string[];
    // Directory to search => patterns for the path of a file from the directory
    directories: Map<string, string[]>;
};
/**
 * Split patterns into the paths without glob syntax and the directories to search.
 * `docs/**\/*.md` searches `docs` for `**\/*.md`.
 * Braces are expanded first, so `{docs,src}/*.md` searches two directories.
 */
const createSearchTargets = (patterns: string[], cwd: string): SearchTargets => {
    const paths: string[] = [];
    const directories = new Map<string, string[]>();
    const globPatterns: string[] = [];
    for (const pattern of patterns) {
        // `\` escapes a character in a pattern, and it is the separator of a path on Windows.
        // A path of a file on Windows, like the result of `path.resolve()`, is a path and not a pattern
        if (path.sep === "\\" && pattern.includes("\\") && existsSync(path.resolve(cwd, pattern))) {
            paths.push(path.resolve(cwd, pattern));
        } else if (pattern.includes("{")) {
            globPatterns.push(...braceExpand(pattern));
        } else {
            globPatterns.push(pattern);
        }
    }
    for (const pattern of globPatterns) {
        const segments = pattern.split("/");
        const globIndex = GLOB_CHARACTERS.test(pattern) ? segments.findIndex((segment) => hasGlobSyntax(segment)) : -1;
        if (globIndex === -1) {
            paths.push(path.resolve(cwd, unescape(pattern)));
            continue;
        }
        const prefix = segments.slice(0, globIndex).map((segment) => unescape(segment));
        // "" is the root (`/*.md`) and "C:" is the root of the drive (`C:/*.md`), not a path from cwd
        const isRoot = prefix.length === 1 && (prefix[0] === "" || /^[A-Za-z]:$/.test(prefix[0]));
        const directory = isRoot ? path.resolve(`${prefix[0]}/`) : path.resolve(cwd, prefix.join("/"));
        const directoryPattern = segments.slice(globIndex).join("/");
        const directoryPatterns = directories.get(directory);
        if (directoryPatterns) {
            directoryPatterns.push(directoryPattern);
        } else {
            directories.set(directory, [directoryPattern]);
        }
    }
    return { paths, directories };
};
const isFile = (filePath: string): boolean => {
    try {
        return statSync(filePath).isFile();
    } catch {
        return false;
    }
};
/**
 * List the names of a directory that are not directories
 */
const listFileNames = (directory: string): string[] => {
    try {
        return readdirSync(directory, { withFileTypes: true })
            .filter((entry) => !entry.isDirectory())
            .map((entry) => entry.name);
    } catch {
        return [];
    }
};
/**
 * Find the files that match the patterns, including dot files.
 * - A pattern that is the path of a directory finds nothing
 * - A symbolic link is in the results as it is, and the files of a linked directory are found
 *   only when the pattern has the path of the link before its first wildcard
 * - With `skipDefaultIgnored`, the directories of DEFAULT_IGNORE_PATTERNS are not read
 * @returns absolute paths with `/` as the separator
 */
const findFiles = async (
    patterns: string[],
    { cwd, skipDefaultIgnored }: { cwd: string; skipDefaultIgnored: boolean }
): Promise<string[]> => {
    const { paths, directories } = createSearchTargets(patterns, cwd);
    const files = new Set<string>();
    for (const filePath of paths) {
        if (isFile(filePath)) {
            files.add(toPosixPath(filePath));
        }
    }
    for (const [directory, directoryPatterns] of directories) {
        const posixDirectory = toPosixPath(directory).replace(/\/$/, "");
        const matchers = directoryPatterns.map((pattern) => createPathMatcher(pattern));
        // Patterns like `*.md` match only the names in the directory
        if (directoryPatterns.every((pattern) => !pattern.includes("/") && !pattern.includes("**"))) {
            for (const name of listFileNames(directory)) {
                if (matchers.some((matcher) => matcher(name))) {
                    files.add(`${posixDirectory}/${name}`);
                }
            }
            continue;
        }
        // @secretlint/walker is an ES module
        const { walkSync } = await import("@secretlint/walker");
        const foundFiles = walkSync({
            cwd: directory,
            // These patterns have the meaning of .gitignore: a file or a directory of the name, at any depth
            extraIgnorePatterns: skipDefaultIgnored ? DEFAULT_IGNORE_NAMES.map((name) => `**/${name}`) : [],
            followSymlinks: false,
            listSymlinks: true
        });
        const directoryPrefix = `${posixDirectory}/`;
        for (const filePath of foundFiles) {
            const pathFromDirectory = filePath.startsWith(directoryPrefix)
                ? filePath.slice(directoryPrefix.length)
                : toPosixPath(path.relative(directory, filePath));
            if (matchers.some((matcher) => matcher(pathFromDirectory))) {
                files.add(filePath);
            }
        }
    }
    return [...files];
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
const createIgnoreMatcher = (ignorePatterns: string[], cwd: string): PathMatcher => {
    const relativeMatchers: PathMatcher[] = [];
    const absoluteMatchers: PathMatcher[] = [];
    for (const ignorePattern of ignorePatterns) {
        const pattern = ignorePattern.replace(/^(?:\.\/)+/, "");
        const matchers = path.isAbsolute(pattern) ? absoluteMatchers : relativeMatchers;
        matchers.push(createPathMatcher(pattern));
    }
    const cwdPrefix = `${toPosixPath(cwd)}/`;
    return (posixFilePath) => {
        const relativePath = posixFilePath.startsWith(cwdPrefix)
            ? posixFilePath.slice(cwdPrefix.length)
            : toPosixPath(path.relative(cwd, posixFilePath));
        return (
            relativeMatchers.some((matcher) => matcher(relativePath) || matcher(`${relativePath}/`)) ||
            absoluteMatchers.some((matcher) => matcher(posixFilePath) || matcher(`${posixFilePath}/`))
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
    const ignoredPatterns: string[] = [...DEFAULT_IGNORE_PATTERNS];

    // Only add ignore patterns if ignoreFilePath is explicitly provided
    if (options.ignoreFilePath) {
        const ignorePatterns = await createIgnorePatterns(cwd, options.ignoreFilePath);
        ignoredPatterns.push(...ignorePatterns);
    }

    debug("search patterns: %o", patterns);
    debug("search ignore patterns: %o", ignoredPatterns);
    // A file path is a pattern that matches the file itself
    // TODO: add pathsToGlobPatterns here
    const foundFiles = await findFiles(patterns, { cwd, skipDefaultIgnored: true });
    const isIgnoredByDefault = createIgnoreMatcher(DEFAULT_IGNORE_PATTERNS, cwd);
    const isIgnoredByIgnoreFile = createIgnoreMatcher(ignoredPatterns.slice(DEFAULT_IGNORE_PATTERNS.length), cwd);
    const notIgnoredFiles = foundFiles.filter((filePath) => {
        // Most paths do not have the names of DEFAULT_IGNORE_PATTERNS, and looking for the names is faster than matching
        const mayBeIgnoredByDefault = DEFAULT_IGNORE_NAMES.some((name) => filePath.includes(`/${name}`));
        return !(mayBeIgnoredByDefault && isIgnoredByDefault(filePath)) && !isIgnoredByIgnoreFile(filePath);
    });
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
