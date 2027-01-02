import { Logger } from "./util/logger.js";
import type { CliOptions } from "./options.js";
import path from "node:path";
import fs from "node:fs";

export const showEmptyRuleWarning = (log: (message: string) => void = Logger.log) => {
    log(`
== No rules found, textlint hasn’t done anything ==

Possible reasons:
* Your textlint config file has no rules.
* You have no config file and you aren’t passing rules via command line.
* Your textlint config has a syntax error.

=> How to set up rules?
https://github.com/textlint/textlint/blob/master/docs/configuring.md
`);
};

const MAX_FILES_IN_NOTICE = 5;
/**
 * A file that no rule checked looks like a file without errors in the results, so tell it in every run.
 * It goes to the standard error, because the standard output has the output of the formatter.
 */
export const showFilesWithoutEntryNotice = (filePaths: string[]) => {
    const names = filePaths.slice(0, MAX_FILES_IN_NOTICE).map((filePath) => path.relative(process.cwd(), filePath));
    const rest = filePaths.length - names.length;
    const count = filePaths.length === 1 ? "1 file matches" : `${filePaths.length} files match`;
    Logger.warn(`${count} no entry of the textlint config, so no rules in the config checked ${
        filePaths.length === 1 ? "it" : "them"
    }:
${names.map((name) => `- ${name}`).join("\n")}${rest > 0 ? `\n- and ${rest} more` : ""}
Add an entry for ${filePaths.length === 1 ? "it" : "them"}. An entry without rules turns off this notice.
`);
};

/**
 * Print results of lining text.
 * @param {string} output the output text which is formatted by {@link TextLintEngine.formatResults}
 * @param {object} options cli option object {@lint ./options.js}
 * @returns {boolean} does print result success?
 */
export function printResults(output: string, options: CliOptions): boolean {
    if (!output) {
        return true;
    }
    const outputFile = options.outputFile;
    if (outputFile) {
        const filePath = path.resolve(process.cwd(), outputFile);
        if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
            Logger.error("Cannot write to output file path, it is a directory: %s", outputFile);
            return false;
        }
        try {
            fs.mkdirSync(path.dirname(filePath), {
                recursive: true
            });
            fs.writeFileSync(filePath, output);
        } catch (ex) {
            Logger.error("There was a problem writing the output file:\n%s", ex);
            return false;
        }
    } else {
        // Use raw stdout write so the output is byte-identical to the
        // content written when --output-file is specified.
        // console.log would append an extra newline. See #2043.
        Logger.write(output);
    }
    return true;
}
