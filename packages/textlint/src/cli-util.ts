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

/**
 * Print results of lining text.
 * An empty output is also written to the output file, so that the file does not keep the result of an earlier run.
 * @param {string} output the output text which is formatted by {@link TextLintEngine.formatResults}
 * @param {object} options cli option object {@lint ./options.js}
 * @returns {boolean} does print result success?
 */
export function printResults(output: string, options: CliOptions): boolean {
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
    } else if (output) {
        // Use raw stdout write so the output is byte-identical to the
        // content written when --output-file is specified.
        // console.log would append an extra newline. See #2043.
        Logger.write(output);
    }
    return true;
}
