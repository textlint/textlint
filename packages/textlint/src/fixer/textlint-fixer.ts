import { TextlintFixResult } from "@textlint/kernel";
import fs from "node:fs/promises";

function overWriteResult(result: TextlintFixResult): Promise<void> {
    const targetFilePath = result.filePath;
    const output = result.output;
    return fs.writeFile(targetFilePath, output);
}

export class TextLintFixer {
    /**
     * write output to each file and return promise
     * A result without applied fixes is not written, so the file is left as it is.
     * The file can be a binary file that was read as UTF-8, and writing its text back would break it.
     * @param textFixMessages
     * @returns {Promise}
     */
    write(textFixMessages: TextlintFixResult[]): Promise<void[]> {
        const promises = textFixMessages.filter((result) => result.applyingMessages.length > 0).map(overWriteResult);
        return Promise.all(promises);
    }
}
