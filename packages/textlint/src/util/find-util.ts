import fs from "node:fs/promises";
import { globSync as fsGlobSync, statSync, type Dirent } from "node:fs";
import debug0 from "debug";
import path from "node:path";
import { pathToGlobPattern } from "path-to-glob-pattern";

const debug = debug0("textlint:find-util");
const DEFAULT_IGNORE_PATTERNS = ["**/.git/**", "**/node_modules/**"];

/**
 * `fs.globSync` and `path.matchesGlob` have no `dot` option: `*`, `?` and `**` do not match names that start with ".".
 * textlint has always matched them (node-glob `dot: true`), so this file emulates it.
 *
 * Search: each pattern is rewritten so that Node matches dot names explicitly
 * (see `toDotPattern`). Node finds dot files under a globstar only since v22.22.1 / v24.13.1 (nodejs/node#61012).
 *
 * Ignore: a leading "." of each segment is replaced with a private-use character in both the path
 * and the pattern, so `*`, `?` and `**` match the replaced names as node-glob does with `dot: true`.
 */
const DOT_MARK = "\u{E000}";
const EXTGLOB_START = /^[!@+*?]\(/;
/**
 * node-glob treats `\x` as an escaped `x`, and Node does not on Windows.
 * Write an escaped character as a character class. On Windows `\` stays a path separator.
 */
const escapeToCharacterClass = (pattern: string): string => {
    if (process.platform === "win32") {
        return pattern;
    }
    return pattern.replace(/\\(.)/g, (_, char: string) => (char === "]" ? "]" : `[${char}]`));
};
const markDotSegments = (value: string): string => {
    return value
        .split("/")
        .map((segment) =>
            segment.startsWith(".") && segment !== "." && segment !== ".." ? DOT_MARK + segment.slice(1) : segment
        )
        .join("/");
};
/**
 * - `**` → `{**,**\/.*\/**}` (and `**\/.*` when it is the last segment)
 * - `*x`, `!(x)`, `@(x)`, ... → `{.,}*x`, `{.,}!(x)`, ...
 * - `?x` → `{?x,.x}`
 */
/**
 * Expand brace lists before `toDotPattern` rewrites segments: an alternative can contain "/" (`{*,**\/*}.md`).
 * Comma lists and nesting only; a range such as `{1..3}` is left to Node.
 */
const expandBraces = (pattern: string): string[] => {
    for (let start = 0; start < pattern.length; start++) {
        if (pattern[start] === "\\") {
            start++;
            continue;
        }
        if (pattern[start] !== "{") {
            continue;
        }
        let depth = 0;
        const commas: number[] = [];
        for (let index = start; index < pattern.length; index++) {
            const char = pattern[index];
            if (char === "\\") {
                index++;
            } else if (char === "{") {
                depth++;
            } else if (char === "," && depth === 1) {
                commas.push(index);
            } else if (char === "}") {
                depth--;
                if (depth > 0) {
                    continue;
                }
                if (commas.length === 0) {
                    break;
                }
                const bounds = [start, ...commas, index];
                const before = pattern.slice(0, start);
                const after = pattern.slice(index + 1);
                return bounds
                    .slice(0, -1)
                    .flatMap((bound, i) => expandBraces(before + pattern.slice(bound + 1, bounds[i + 1]) + after));
            }
        }
    }
    return [pattern];
};
const toDotPattern = (pattern: string): string => {
    const segments = pattern.split("/");
    return segments
        .map((segment, index) => {
            if (segment === "**") {
                return index === segments.length - 1 ? "{**,**/.*/**,**/.*}" : "{**,**/.*/**}";
            }
            if (segment.startsWith("*") || EXTGLOB_START.test(segment)) {
                return `{.,}${segment}`;
            }
            if (segment.startsWith("?")) {
                return `{${segment},.${segment.slice(1)}}`;
            }
            return segment;
        })
        .join("/");
};
const toPosixPath = (filePath: string): string => filePath.split(path.sep).join("/");
const IS_CASE_INSENSITIVE = process.platform === "darwin" || process.platform === "win32";
const normalizeName = (name: string): string => (IS_CASE_INSENSITIVE ? name.toLowerCase() : name);
const GLOB_MAGIC = /[*?[\]{}()!@+]/;
/**
 * Return the last segment of the pattern if it is a literal name.
 * The ignore matcher calls `path.matchesGlob` only for paths that contain the name.
 */
const lastLiteralSegment = (pattern: string): string | undefined => {
    const last = pattern
        .split("/")
        .filter((segment) => segment !== "")
        .at(-1);
    return last !== undefined && !GLOB_MAGIC.test(last) ? normalizeName(last) : undefined;
};
type IgnoreMatcher = {
    // the file is ignored
    ignored: (absolutePath: string) => boolean;
    // the files in the directory are ignored
    childrenIgnored: (absolutePath: string) => boolean;
};
/**
 * Same rules as node-glob's Ignore:
 * a relative pattern matches the path relative to cwd, an absolute pattern matches the absolute path,
 * and a pattern that ends with `/**` ignores the directory and its children.
 */
const createIgnoreMatcher = (cwd: string, ignorePatterns: string[]): IgnoreMatcher => {
    const patterns = ignorePatterns.map((pattern) => {
        const normalized = escapeToCharacterClass(pattern).replace(/^(\.\/)+/, "");
        const marked = markDotSegments(normalized);
        const children = normalized.endsWith("/**");
        return {
            absolute: path.isAbsolute(normalized),
            children,
            pattern: marked,
            literal: lastLiteralSegment(children ? marked.slice(0, -3) : marked)
        };
    });
    const childrenPatterns = patterns.filter((pattern) => pattern.children);
    const toTarget = (absolutePath: string, absolute: boolean): string => {
        const target = absolute ? absolutePath : path.relative(cwd, absolutePath) || ".";
        return markDotSegments(toPosixPath(target));
    };
    const markedName = (absolutePath: string): string => normalizeName(markDotSegments(path.basename(absolutePath)));
    return {
        ignored(absolutePath) {
            const name = markedName(absolutePath);
            let segments: Set<string> | undefined;
            return patterns.some(({ absolute, children, pattern, literal }) => {
                if (literal !== undefined) {
                    if (children) {
                        // `x/**` matches the files under a directory named x.
                        // fs.globSync does not always prune the directory (e.g. a pattern that is a file path)
                        segments ??= new Set(normalizeName(markDotSegments(toPosixPath(absolutePath))).split("/"));
                        if (!segments.has(literal)) {
                            return false;
                        }
                    } else if (literal !== name) {
                        return false;
                    }
                }
                const target = toTarget(absolutePath, absolute);
                return path.matchesGlob(target, pattern) || path.matchesGlob(`${target}/`, pattern);
            });
        },
        childrenIgnored(absolutePath) {
            const name = markedName(absolutePath);
            return childrenPatterns.some(({ absolute, pattern, literal }) => {
                if (literal !== undefined && literal !== name) {
                    return false;
                }
                return path.matchesGlob(`${toTarget(absolutePath, absolute)}/`, pattern);
            });
        }
    };
};
const isFile = (dirent: Dirent, absolutePath: string): boolean => {
    if (dirent.isFile()) {
        return true;
    }
    if (dirent.isSymbolicLink()) {
        return statSync(absolutePath, { throwIfNoEntry: false })?.isFile() ?? false;
    }
    return false;
};
/**
 * Find files with `fs.globSync`.
 * Behaves like node-glob's `globSync(patterns, { cwd, absolute: true, nodir: true, dot: true, ignore })`.
 */
const globFiles = (patterns: string[], options: { cwd: string; ignore?: string[] }): string[] => {
    const cwd = options.cwd;
    const ignoreMatcher = options.ignore ? createIgnoreMatcher(cwd, options.ignore) : undefined;
    const direntPath = (dirent: Dirent) => path.resolve(cwd, dirent.parentPath, dirent.name);
    const dirents = fsGlobSync(
        patterns.flatMap((pattern) => expandBraces(escapeToCharacterClass(pattern))).map(toDotPattern),
        {
            cwd,
            withFileTypes: true,
            exclude: ignoreMatcher
                ? (dirent: Dirent) => dirent.isDirectory() && ignoreMatcher.childrenIgnored(direntPath(dirent))
                : undefined
        }
    );
    const files = new Set<string>();
    for (const dirent of dirents) {
        const absolutePath = direntPath(dirent);
        if (!isFile(dirent, absolutePath)) {
            continue;
        }
        if (ignoreMatcher?.ignored(absolutePath)) {
            continue;
        }
        files.add(absolutePath);
    }
    return Array.from(files);
};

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
/**
 * globby wrapper that support ignore options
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
    // Glob support file path, we can pass file path directly
    // https://github.com/azu/node-glob-example
    // TODO: add pathsToGlobPatterns here
    const files = globFiles(patterns, {
        cwd,
        ignore: ignoredPatterns
    });
    debug("found files: %o", files);
    if (files.length > 0) {
        return {
            ok: true,
            items: files
        };
    }
    // If ignore file is matched and result is empty, it should be ignored
    const filesWithoutIgnoreFiles = globFiles(patterns, {
        cwd
        // no ignore
    });
    const isEmptyResultByIgnoreFile = files.length === 0 && filesWithoutIgnoreFiles.length !== 0;
    if (isEmptyResultByIgnoreFile) {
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
