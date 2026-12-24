import type { TextlintMessage } from "@textlint/types";

const removeBOM = (text: string) => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);

/**
 * Return true if the text of the plugin differs from the original text, such as the text of a binary file.
 * A BOM is ignored because textlint keeps it apart from the text.
 * @param originalText the text given to `preProcess`
 * @param pluginText the text that `preProcess` returned
 */
export const isTransformedText = (originalText: string, pluginText: string): boolean => {
    return originalText !== pluginText && removeBOM(originalText) !== removeBOM(pluginText);
};

/**
 * Remove `fix` from messages.
 * It is for a plugin that does not support fixes, and for a text that the plugin transformed:
 * the range of `fix` is a range of the transformed text, so it can not be applied to the original text.
 */
export const removeFixFromMessages = (messages: TextlintMessage[]): TextlintMessage[] => {
    return messages.map((message) => {
        if (message.fix === undefined) {
            return message;
        }
        const { fix: _fix, ...messageWithoutFix } = message;
        return messageWithoutFix;
    });
};
