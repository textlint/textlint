import fs from "node:fs/promises";
import { lstatSync, type Stats } from "node:fs";
import debug0 from "debug";
import path from "node:path";
import { pathToGlobPattern } from "path-to-glob-pattern";

const debug = debug0("textlint:find-util");
/**
 * The name of the ignore files that the CLI reads in the current directory and its subdirectories
 */
export const DEFAULT_IGNORE_FILE_NAME = ".textlintignore";
/**
 * The CLI reads `.gitignore` files too, unless `--no-gitignore` is given
 */
export const GITIGNORE_FILE_NAME = ".gitignore";
/**
 * Directories that are never searched.
 * They are rules of .gitignore, and the walker does not read these directories.
 */
const DEFAULT_IGNORE_RULES = ["**/.git", "**/node_modules"];

/**
 * Convert file paths to glob patterns
 * @param patterns file paths or patterns
 * @param options
 */
export function pathsToGlobPatterns(
    patterns: string[],
    options: { extensions?: string[]; cwd?: string } = {}
): string[] {
    const cwd = options.cwd || process.cwd();
    const processPatterns = pathToGlobPattern({
        extensions: options.extensions || [],
        cwd
    });
    return patterns.map((pattern) => {
        // Only a directory becomes `dir/**/*.{ext}`.
        // A symbolic link is kept as it is: the walker does not follow it, and does not report "not found" for it.
        // Other arguments are kept as they are: path-to-glob-pattern normalizes them as paths, which changes a glob pattern such as `!(docs)/../*.md`
        const converted = lstatOrNull(path.resolve(cwd, pattern))?.isDirectory() ? processPatterns(pattern) : pattern;
        // The walker reads `!` at the start of an entry as an exclusion.
        // `./` keeps an argument such as `!(README).md` or `!name.md` an entry that selects files
        return converted.startsWith("!") ? `./${converted}` : converted;
    });
}
const lstatOrNull = (filePath: string): Stats | null => {
    try {
        return lstatSync(filePath);
    } catch {
        return null;
    }
};
export type SearchFilesOptions = {
    cwd: string;
    /**
     * The path of an ignore file.
     * Its rules have the meaning of `.gitignore`, and they are matched from `cwd`.
     */
    ignoreFilePath?: string;
    /**
     * The names of ignore files, such as `[".textlintignore"]`, that are read in `cwd` and in each of its subdirectories.
     * The rules of a file have the meaning of `.gitignore`, and they apply to its directory and below.
     */
    ignoreFileNames?: string[];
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
const readIgnoreRules = async (cwd: string, ignoreFilePath: string): Promise<string[]> => {
    try {
        const normalizeIgnoreFilePath = path.resolve(cwd, ignoreFilePath);
        const ignoreFileContent = await fs.readFile(normalizeIgnoreFilePath, "utf-8");
        // The walker reads comments and blank lines in the same way as Git
        return ignoreFileContent.split(/\r?\n/);
    } catch (error) {
        // If ignore file doesn't exist, return empty array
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
 * @secretlint/walker is an ES module, and textlint is built as CommonJS
 */
const importWalker = () => import("@secretlint/walker");
type Walk = Awaited<ReturnType<typeof importWalker>>["walk"];
let walkPromise: Promise<Walk> | undefined;
const loadWalk = (): Promise<Walk> => {
    walkPromise ??= importWalker().then((mod) => mod.walk);
    return walkPromise;
};
/**
 * The walker returns paths with `/`. Return the paths of the platform.
 */
const toPlatformPaths = (files: string[]): string[] => {
    return path.sep === "/" ? files : files.map((filePath) => path.normalize(filePath));
};
/**
 * Search files that match the patterns, and leave out ignored files
 * @param patterns file paths, directory paths, or glob patterns
 * @param options
 */
export const searchFiles = async (patterns: string[], options: SearchFilesOptions): Promise<SearchFilesResult> => {
    const cwd = options.cwd ?? process.cwd();
    // The walker walks all of cwd for no pattern
    if (patterns.length === 0) {
        return {
            ok: false,
            errors: [
                {
                    type: "SearchFilesNoTargetFileError"
                }
            ]
        };
    }
    const walk = await loadWalk();
    const ignoreRules: string[][] = [DEFAULT_IGNORE_RULES];
    if (options.ignoreFilePath) {
        ignoreRules.push(await readIgnoreRules(cwd, options.ignoreFilePath));
    }
    const ignoreFileNames = options.ignoreFileNames ?? [];
    debug("search patterns: %o", patterns);
    debug("search ignore rules: %o, ignore files: %o", ignoreRules, ignoreFileNames);
    const walkOptions = {
        cwd,
        patterns,
        // textlint has found dot files such as `.github/*.md`
        dot: true,
        // A symbolic link is not followed, and it is not in the results
        followSymlinks: false
    };
    const files = await walk({
        ...walkOptions,
        ignoreFileNames,
        ignoreRules
    });
    debug("found files: %o", files);
    if (files.length > 0) {
        return {
            ok: true,
            items: toPlatformPaths(files)
        };
    }
    // If the result is empty because all files are ignored by ignore files or are symbolic links, it is not an error.
    // This walk does not read ignore files, and it does not search .git and node_modules either.
    // It lists symbolic links without reading their targets.
    const filesWithoutIgnoreFiles = await walk({
        ...walkOptions,
        ignoreRules: [DEFAULT_IGNORE_RULES],
        listSymlinks: true
    });
    if (filesWithoutIgnoreFiles.length !== 0) {
        debug(
            "all files are ignored by ignore files or are symbolic links. ignored files: %o",
            filesWithoutIgnoreFiles
        );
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
