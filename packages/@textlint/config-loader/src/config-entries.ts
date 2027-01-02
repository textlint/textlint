import type { TextlintRcConfig, TextlintRcConfigEntry, TextlintRcConfigRoot } from "./TextlintRcConfig.js";

const isObject = (value: unknown): value is Record<string, unknown> => {
    return typeof value === "object" && value !== null && !Array.isArray(value);
};

/**
 * Return true if the config is written for certain files: a list of entries, or an object that has `files` by mistake
 */
export const isPerFileConfig = (rawConfig: unknown): boolean => {
    return Array.isArray(rawConfig) || (isObject(rawConfig) && "files" in rawConfig);
};

/**
 * Name of an entry in error messages. The position starts from 1.
 */
export const getEntryName = (index: number, entry?: Pick<TextlintRcConfigEntry, "files">): string => {
    const name = `Entry ${index + 1} of the config`;
    return entry ? `${name} (files: ${JSON.stringify(entry.files)})` : name;
};

const validateEntry = (entry: unknown, index: number): string | undefined => {
    if (!isObject(entry)) {
        return `${getEntryName(index)} should be an object that has \`files\`.`;
    }
    if (!("files" in entry)) {
        return `${getEntryName(
            index
        )} has no \`files\`. Add a list of glob patterns, such as \`"files": ["**/*"]\` for all remaining files.`;
    }
    const files = entry.files;
    if (!Array.isArray(files) || files.length === 0 || !files.every((file) => typeof file === "string" && file)) {
        return `\`files\` of entry ${index + 1} of the config should be a list that has one or more glob patterns.`;
    }
    return undefined;
};

/**
 * Check `files` of the config
 */
export const validateFilesOfConfig = (rawConfig: TextlintRcConfigRoot | TextlintRcConfig): Error[] => {
    if (Array.isArray(rawConfig)) {
        return rawConfig
            .map(validateEntry)
            .filter((message) => message !== undefined)
            .map((message) => new Error(message));
    }
    if (isPerFileConfig(rawConfig)) {
        return [
            new Error(
                `\`files\` can be used only in a list of configs. Write the config as a list, such as \`[{ "files": ["**/*.md"], "rules": {} }]\`.`
            )
        ];
    }
    return [];
};
