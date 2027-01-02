// LICENSE : MIT
import debug0 from "debug";
import { CliOptions, options } from "./options.js";
import { createConfigFile } from "./config/config-initializer.js";
import { TextLintFixer } from "./fixer/textlint-fixer.js";
import { Logger } from "./util/logger.js";
import { loadBuiltinPlugins, loadTextlintrc } from "./loader/TextlintrcLoader.js";
import { loadCliDescriptor } from "./loader/CliLoader.js";
import { createDescriptorSelector } from "./util/descriptor-selector.js";
import { createLinter, TextlintFileSearchError } from "./createLinter.js";
import { SeverityLevel } from "./shared/type/SeverityLevel.js";
import { printResults, showEmptyRuleWarning, showFilesWithoutEntryNotice } from "./cli-util.js";
import { loadFixerFormatter, loadLinterFormatter } from "./formatter.js";
import type { McpServerOptions } from "./mcp/server.js";
import { profiler } from "@textlint/kernel";
import { getTextlintVersion } from "./util/package-json.js";
import {
    createProfileReport,
    formatProfileReportAsJSON,
    formatProfileReportAsMarkdown
} from "./profile/profile-report.js";

const debug = debug0("textlint:cli");
type StdinExecuteOption = {
    cliOptions: CliOptions;
    text: string;
    stdinFilename: string;
};
type ExecuteOptions =
    | {
          cliOptions: CliOptions;
          files: string[];
      }
    | StdinExecuteOption;
const isStdinExecution = (executeOptions: ExecuteOptions): executeOptions is StdinExecuteOption => {
    return "text" in executeOptions;
};
/**
 * The text of stdin is not in a file, so pass it to the formatter.
 * `loadFormatter()` reads the other files.
 */
const getStdinSource = (executeOptions: ExecuteOptions) => {
    if (!isStdinExecution(executeOptions)) {
        return undefined;
    }
    return (filePath: string) => (filePath === executeOptions.stdinFilename ? executeOptions.text : undefined);
};

const loadDescriptor = async (cliOptions: CliOptions) => {
    const cliDescriptor = await loadCliDescriptor(cliOptions);
    debug("cliDescriptor: %j", cliDescriptor);
    const textlintrcDescriptor = cliOptions.textlintrc
        ? await loadTextlintrc({
              configFilePath: cliOptions.config,
              node_modulesDir: cliOptions.rulesBaseDirectory
          })
        : await loadBuiltinPlugins();
    debug("textlintrcDescriptor: %j", textlintrcDescriptor);
    const mergedDescriptor = cliDescriptor.concat(textlintrcDescriptor);
    debug("mergedDescriptor: %j", mergedDescriptor);
    return mergedDescriptor;
};
/**
 * With --profile, the standard output has the summary of the profile instead of the results.
 * The results are written only to --output-file.
 */
const printResultsOrSkip = (output: string, cliOptions: CliOptions): boolean => {
    if (cliOptions.profile && !cliOptions.outputFile) {
        return true;
    }
    return printResults(output, cliOptions);
};
const printProfile = (cliOptions: CliOptions, isStdin: boolean) => {
    const entries = profiler.getEntries();
    const report = createProfileReport(entries, {
        // performance.now() is the time since the start of the process
        total: performance.now(),
        // count the files that the kernel processed: files that --cache skips are not counted
        files: isStdin ? 1 : entries.filter((entry) => entry.type === "file").length
    });
    const cwd = process.cwd();
    Logger.write(
        cliOptions.format === "json"
            ? formatProfileReportAsJSON(report, { cwd })
            : formatProfileReportAsMarkdown(report, { cwd })
    );
};
/**
 * Encapsulates all CLI behavior for eslint. Makes it easier to test as well as
 * for other Node.js programs to effectively run the CLI.
 */
export const cli = {
    /**
     * Executes the CLI based on an array of arguments that is passed in.
     * @param {string|string[]} args The arguments to process.
     * @param {string} [text] The text to lint (used for TTY).
     * @returns {Promise<number>} The exit code for the operation.
     */
    async execute(args: string | Array<string>, text?: string): Promise<number> {
        let currentOptions;
        // version from package.json
        const version = getTextlintVersion();
        try {
            currentOptions = options.parse(args);
        } catch (error) {
            Logger.error(error);
            return Promise.resolve(1);
        }
        const files = currentOptions._;
        debug("cliOptions: %j", currentOptions);
        if (currentOptions.version) {
            Logger.log(`v${version}`);
        } else if (currentOptions.init) {
            return createConfigFile({
                dir: process.cwd(),
                verbose: !currentOptions.quiet
            });
        } else if (currentOptions.printConfig) {
            if (files.length > 1) {
                Logger.error("--print-config accepts only one file, because the config can differ for each file.");
                return Promise.resolve(1);
            }
            const loadedDescriptor = await loadDescriptor(currentOptions);
            // The file does not have to exist
            const descriptor =
                files.length === 1
                    ? createDescriptorSelector(loadedDescriptor, { cwd: process.cwd() })(files[0]).descriptor
                    : loadedDescriptor;
            Logger.log(JSON.stringify(descriptor, null, 4));
            return Promise.resolve(0);
        } else if (currentOptions.mcp) {
            // Map CLI options to MCP server options
            const mcpOptions: McpServerOptions = {
                configFilePath: currentOptions.config,
                node_modulesDir: currentOptions.rulesBaseDirectory,
                ignoreFilePath: currentOptions.ignorePath,
                quiet: currentOptions.quiet,
                debug: currentOptions.debug,
                cwd: process.cwd()
            };

            // Load the MCP server only when `--mcp` is used.
            // The MCP SDK and zod take a large part of the startup time of the CLI.
            const { connectStdioMcpServer } = await import("./mcp/server.js");
            const mcpServerHandle = await connectStdioMcpServer(mcpOptions);
            const closeMcpServer = () => {
                void mcpServerHandle.close().finally(() => {
                    process.exitCode = 0;
                });
            };
            process.once("SIGINT", closeMcpServer);
            process.once("SIGTERM", closeMcpServer);
            return 0;
        } else if (currentOptions.help || (!files.length && !text)) {
            Logger.log(options.generateHelp());
        } else {
            // specify file name of stdin content
            const stdinFilename = currentOptions.stdinFilename;
            debug(`textlint --version: ${version}`);
            debug(`Running on ${text ? "text" : "files"}, stdin-filename: ${stdinFilename}`);
            if (text) {
                if (!stdinFilename) {
                    throw new Error("Please specify --stdin-filename option");
                }
                return this.executeWithOptions({
                    cliOptions: currentOptions,
                    text,
                    stdinFilename
                });
            } else {
                return this.executeWithOptions({
                    cliOptions: currentOptions,
                    files
                });
            }
        }
        return Promise.resolve(0);
    },

    /**
     * execute with cli options
     * @returns {Promise<number>} exit status
     *   - 0: Success (no lint errors, or files ignored/not found when mixed with existing files)
     *   - 1: Lint errors found or unexpected errors
     *   - 2: File search errors (no files found matching the specified patterns) or fatal errors
     */
    async executeWithOptions(executeOptions: ExecuteOptions): Promise<number> {
        const cliOptions = executeOptions.cliOptions;
        if (!cliOptions.profile) {
            return this._executeWithOptions(executeOptions);
        }
        profiler.enable();
        // the time from the start of the process until the CLI starts to lint
        profiler.record("startup", undefined, performance.now());
        try {
            return await this._executeWithOptions(executeOptions);
        } finally {
            printProfile(cliOptions, isStdinExecution(executeOptions));
            profiler.disable();
        }
    },

    async _executeWithOptions(executeOptions: ExecuteOptions): Promise<number> {
        const cliOptions = executeOptions.cliOptions;
        // cli > textlintrc
        // if cli and textlintrc have same option, cli option is prior.
        const descriptor = await profiler.measureAsync("load-config", undefined, () => loadDescriptor(cliOptions));
        if (!descriptor.hasEnabledRule) {
            // the summary of --profile is on the standard output, so the warning goes to the standard error
            showEmptyRuleWarning(cliOptions.profile ? Logger.error : Logger.log);
            return Promise.resolve(1);
        }
        let filesWithoutEntry: string[] = [];
        const linter = createLinter({
            cache: cliOptions.cache,
            cacheLocation: cliOptions.cacheLocation,
            cacheStrategy: cliOptions.cacheStrategy,
            quiet: cliOptions.quiet,
            ignoreFilePath: cliOptions.ignorePath,
            descriptor,
            onFilesWithoutEntry: (filePaths) => {
                filesWithoutEntry = filePaths;
            }
        });

        try {
            if (cliOptions.fix) {
                // --fix
                // load the formatter first, so that an unavailable formatter is reported before processing files
                const formatter = await loadFixerFormatter({
                    formatterName: cliOptions.format,
                    color: cliOptions.color,
                    getSource: getStdinSource(executeOptions)
                });
                const results = isStdinExecution(executeOptions)
                    ? [await linter.fixText(executeOptions.text, executeOptions.stdinFilename)]
                    : await linter.fixFiles(executeOptions.files);
                debug("fix results: %j", results);
                const output = profiler.measure("format", undefined, () => formatter.format(results));
                // --dry-run
                if (cliOptions.dryRun) {
                    debug("Enable dry-run mode");
                    return printResultsOrSkip(output, cliOptions) ? Promise.resolve(0) : Promise.resolve(2);
                }
                // modify file and return exit status
                // --stdin-filename only tells the file type of the text of stdin, so the file of that name is not written
                if (!isStdinExecution(executeOptions)) {
                    const fixer = new TextLintFixer();
                    await profiler.measureAsync("write-files", undefined, () => fixer.write(results));
                }
                if (printResultsOrSkip(output, cliOptions)) {
                    if (cliOptions.outputFile) {
                        return 0; // if --output-file option is specified, exit status is always 0
                    }
                    // --fix result has remaining errors, return 1
                    const hasErrorMessage = results.some((result) => {
                        return result.remainingMessages.some((message) => message.severity === SeverityLevel.error);
                    });
                    return hasErrorMessage ? 1 : 0;
                } else {
                    return 2;
                }
            } else {
                // lint as default
                // load the formatter first, so that an unavailable formatter is reported before processing files
                const formatter = await loadLinterFormatter({
                    formatterName: cliOptions.format,
                    color: cliOptions.color,
                    getSource: getStdinSource(executeOptions)
                });
                const results = isStdinExecution(executeOptions)
                    ? [await linter.lintText(executeOptions.text, executeOptions.stdinFilename)]
                    : await linter.lintFiles(executeOptions.files);
                debug("lint results: %j", results);
                const output = profiler.measure("format", undefined, () => formatter.format(results));
                if (printResultsOrSkip(output, cliOptions)) {
                    if (cliOptions.outputFile) {
                        return 0; // if --output-file option is specified, exit status is always 0
                    }
                    const hasErrorMessage = results.some((result) => {
                        return result.messages.some((message) => message.severity === SeverityLevel.error);
                    });
                    return hasErrorMessage ? 1 : 0;
                } else {
                    return 2;
                }
            }
        } catch (error) {
            // Handle file search errors with exit status 2
            if (error instanceof TextlintFileSearchError) {
                Logger.error(error);
                return 2;
            }
            // Handle other unexpected errors
            Logger.error("Unexpected error during file processing:", error);
            return 1;
        } finally {
            if (filesWithoutEntry.length > 0) {
                showFilesWithoutEntryNotice(filesWithoutEntry);
            }
        }
    }
};
