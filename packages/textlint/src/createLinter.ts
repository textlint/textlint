// LICENSE : MIT
"use strict";
import { profiler, TextlintKernel, TextlintKernelDescriptor, TextlintResult } from "@textlint/kernel";
import {
    searchFiles,
    scanFilePath,
    ScanFilePathResult,
    pathsToGlobPatterns,
    SearchFilesResultError
} from "./util/find-util.js";
import { ExecuteFileBackerManager } from "./engine/execute-file-backer-manager.js";
import { CacheBacker } from "./engine/execute-file-backers/cache-backer.js";
import path from "node:path";
import crypto from "node:crypto";
import fs from "node:fs";
import { Logger } from "./util/logger.js";
import { TextlintFixResult } from "@textlint/types";
import debug0 from "debug";
import { separateByAvailability } from "./util/separate-by-availability.js";
import { getTextlintVersion } from "./util/package-json.js";
import { collectPackageVersions } from "./util/package-versions.js";

const debug = debug0("textlint:createTextlint");

// File Search Custom Error
export class TextlintFileSearchError extends Error {
    public readonly name = "TextlintFileSearchError";
    public readonly errors: SearchFilesResultError[];
    public readonly patterns: string[];

    constructor({ errors, patterns }: { errors: SearchFilesResultError[]; patterns: string[] }) {
        super(`Not found target files.
        
Patterns: ${patterns.join(", ")}        
Reason: ${errors.map((e) => e.type).join(", ") || "Unknown error"}`);
        this.errors = errors;
        this.patterns = patterns;
    }
}

export type CreateLinterOptions = {
    // You can get config descriptor from `loadTextlintrc()`
    descriptor: TextlintKernelDescriptor;
    ignoreFilePath?: string;
    quiet?: boolean;
    cache?: boolean;
    cacheLocation?: string;
    cacheStrategy?: "metadata" | "content";
    /**
     * The current working directory
     */
    cwd?: string;
};
/**
 * Rules are in the order in which they were loaded, and the order can differ between runs of the same config.
 */
const toSortedJSON = (items: object[]): string[] => items.map((item) => JSON.stringify(item)).sort();

const createHashForDescriptor = async (descriptor: TextlintKernelDescriptor): Promise<string> => {
    try {
        const version = getTextlintVersion();
        const { rule, filterRule, ...others } = descriptor.toJSON();
        // Keep the order of plugins, because textlint uses the first plugin that supports the file extension
        const toString = JSON.stringify([toSortedJSON(rule), toSortedJSON(filterRule), others]);
        const { rules = [], filterRules = [], plugins = [] } = descriptor.toKernelOptions();
        const packageVersions = collectPackageVersions([...rules, ...filterRules, ...plugins])
            .sort()
            .join(",");
        const md5 = crypto.createHash("md5");
        return md5.update(`${version}-${toString}-${packageVersions}`, "utf8").digest("hex");
    } catch (error) {
        // Fallback for some env
        // https://github.com/textlint/textlint/issues/597
        Logger.warn("Use random value as hash because calculating hash value throw error", error);
        return crypto.randomBytes(20).toString("hex");
    }
};

const createExecutor = async (options: CreateLinterOptions): Promise<ExecuteFileBackerManager> => {
    const executeFileBackerManager = new ExecuteFileBackerManager();
    if (options.cache) {
        const hashOfDescriptor = await createHashForDescriptor(options.descriptor);
        const cacheBaker = new CacheBacker({
            cache: options.cache ?? false,
            cacheLocation: options.cacheLocation ?? path.resolve(process.cwd(), ".textlintcache"),
            // The result with `quiet` has no warnings, so a file cached with it can have messages without it
            hash: options.quiet ? `${hashOfDescriptor}-quiet` : hashOfDescriptor,
            cacheStrategy: options.cacheStrategy ?? "metadata"
        });
        executeFileBackerManager.add(cacheBaker);
    }
    return executeFileBackerManager;
};

export const createLinter = (options: CreateLinterOptions) => {
    const cwd = options.cwd ?? process.cwd();
    const kernel = new TextlintKernel({
        quiet: options.quiet
    });
    const baseOptions = options.descriptor.toKernelOptions();
    return {
        /**
         * Lint files
         * Note: lintFiles respect ignore file
         * @param {String[]} filesOrGlobs An array of file path and directory names, or glob.
         * @returns {Promise<TextlintResult[]>} The results for all files that were linted.
         */
        async lintFiles(filesOrGlobs: string[]): Promise<TextlintResult[]> {
            const executeFileBackerManager = await createExecutor(options);
            const patterns = pathsToGlobPatterns(filesOrGlobs, {
                extensions: options.descriptor.availableExtensions
            });
            const searchResult = await profiler.measureAsync("search-files", undefined, () =>
                searchFiles(patterns, {
                    cwd,
                    ignoreFilePath: options.ignoreFilePath
                })
            );
            if (!searchResult.ok) {
                debug(
                    "Failed to search files with patterns: %j. Reason: %s",
                    patterns,
                    searchResult.errors.map((e) => e.type).join(", ") || "Unknown error"
                );
                throw new TextlintFileSearchError({ errors: searchResult.errors, patterns });
            }
            const targetFiles = searchResult.items;
            const { availableFiles, unAvailableFiles } = separateByAvailability(targetFiles, {
                extensions: options.descriptor.availableExtensions
            });
            debug("Available extensions: %j", options.descriptor.availableExtensions);
            debug("Process files: %j", availableFiles);
            debug("No Process files that are un-support extensions: %j", unAvailableFiles);
            const results = await profiler.measureAsync("lint", undefined, () =>
                executeFileBackerManager.process(availableFiles, async (filePath: string) => {
                    const absoluteFilePath = path.resolve(process.cwd(), filePath);
                    // The files are processed a few at a time, and reading a file when its turn comes
                    // takes less time with the synchronous API than through the thread pool
                    const fileContent = fs.readFileSync(filePath, "utf-8");
                    const kernelOptions = {
                        ext: path.extname(filePath),
                        filePath: absoluteFilePath,
                        ...baseOptions
                    };
                    return kernel.lintText(fileContent, kernelOptions);
                })
            );
            return results;
        },
        /**
         * Lint text
         * Note: lintText does not respect ignore file
         * You can detect the file path is ignored or not by `scanFilePath()`
         * @param text
         * @param filePath
         */
        async lintText(text: string, filePath: string): Promise<TextlintResult> {
            const kernelOptions = {
                ext: path.extname(filePath),
                filePath,
                ...baseOptions
            };
            return profiler.measureAsync("lint", undefined, () => kernel.lintText(text, kernelOptions));
        },
        /**
         * Lint files and fix them
         * Note: fixFiles respect ignore file
         * @param fileOrGlobs An array of file path and directory names, or glob.
         * @returns {Promise<TextlintFixResult[]>} The results for all files that were linted and fixed.
         */
        async fixFiles(fileOrGlobs: string[]): Promise<TextlintFixResult[]> {
            // The cache has the files that had no messages in a lint, and it does not have the text of a file.
            // A fix needs the text of all files for its results, and it does not run the rules that only lint,
            // so it does not use the cache or add files to it.
            const executeFileBackerManager = await createExecutor({ ...options, cache: false });
            const patterns = pathsToGlobPatterns(fileOrGlobs, {
                extensions: options.descriptor.availableExtensions
            });
            const searchResult = await profiler.measureAsync("search-files", undefined, () =>
                searchFiles(patterns, {
                    cwd,
                    ignoreFilePath: options.ignoreFilePath
                })
            );
            if (!searchResult.ok) {
                debug(
                    "Failed to search files with patterns: %j. Reason: %s",
                    patterns,
                    searchResult.errors.map((e) => e.type).join(", ") || "Unknown error"
                );
                throw new TextlintFileSearchError({ errors: searchResult.errors, patterns });
            }
            const targetFiles = searchResult.items;
            const { availableFiles, unAvailableFiles } = separateByAvailability(targetFiles, {
                extensions: options.descriptor.availableExtensions
            });
            debug("Available extensions: %j", options.descriptor.availableExtensions);
            debug("Process files: %j", availableFiles);
            debug("No Process files that are un-support extensions: %j", unAvailableFiles);
            const results = await profiler.measureAsync("fix", undefined, () =>
                executeFileBackerManager.process(availableFiles, async (filePath: string) => {
                    const absoluteFilePath = path.resolve(process.cwd(), filePath);
                    // The files are processed a few at a time, and reading a file when its turn comes
                    // takes less time with the synchronous API than through the thread pool
                    const fileContent = fs.readFileSync(filePath, "utf-8");
                    const kernelOptions = {
                        ext: path.extname(filePath),
                        filePath: absoluteFilePath,
                        ...baseOptions
                    };
                    return kernel.fixText(fileContent, kernelOptions);
                })
            );
            return results;
        },
        /**
         * Lint text and fix it
         * Note: fixText does not respect ignore file
         * You can detect the file path is ignored or not by `scanFilePath()`
         * @param text
         * @param filePath
         */
        async fixText(text: string, filePath: string): Promise<TextlintFixResult> {
            const kernelOptions = {
                ext: path.extname(filePath),
                filePath,
                ...baseOptions
            };
            return profiler.measureAsync("fix", undefined, () => kernel.fixText(text, kernelOptions));
        },
        /**
         * Scan file path and return scan result
         * If you want to know the file is ignored by ignore file, use this function
         * Return { status "ok" | "ignored" | "error" } object:
         * - ok: found file and allow to lint/fix
         * - ignored: found file, and it is ignored by ignore file
         * - error: not found file
         * @param filePath
         * @returns {Promise<ScanFilePathResult>}
         */
        async scanFilePath(filePath: string): Promise<ScanFilePathResult> {
            return scanFilePath(filePath, {
                cwd,
                ignoreFilePath: options.ignoreFilePath
            });
        }
    };
};
