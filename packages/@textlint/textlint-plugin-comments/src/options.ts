// LICENSE : MIT
"use strict";
import type { TextlintPluginOptions } from "@textlint/types";
import { languages as builtInLanguages, type LanguageDefinition } from "./languages.js";

export type CommentsPluginOptions = {
    /**
     * Language of file extensions and file names. `false` excludes the files.
     * For example, `{ ".inc": "php", ".json": false }`
     */
    extensions?: Record<string, string | false>;
    /**
     * Definitions of languages. A definition replaces the built-in definition that has the same name
     */
    languages?: Record<string, LanguageDefinition>;
};

export type LanguageTable = {
    languages: Record<string, LanguageDefinition>;
    /** Names of the languages of each file extension or file name */
    extensions: Map<string, string[]>;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const DEFINITION_KEYS = ["extensions", "detect", "lineComments", "blockComments", "strings", "embedded"];

const validateLanguage = (name: string, definition: unknown) => {
    if (!isObject(definition)) {
        throw new Error(`"languages.${name}" should be an object`);
    }
    for (const [key, value] of Object.entries(definition)) {
        if (!DEFINITION_KEYS.includes(key)) {
            throw new Error(`"languages.${name}.${key}" is unknown. Available: ${DEFINITION_KEYS.join(", ")}`);
        }
        if (key !== "detect" && !Array.isArray(value)) {
            throw new Error(`"languages.${name}.${key}" should be an array`);
        }
    }
};

/**
 * Merge the options with the built-in languages
 */
export const createLanguageTable = (options: TextlintPluginOptions = {}): LanguageTable => {
    const { extensions: extensionOptions = {}, languages: languageOptions = {} } = options as CommentsPluginOptions;
    if (!isObject(languageOptions)) {
        throw new Error(
            `"languages" should be an object: { "name": { "extensions": [".ext"], "lineComments": ["#"] } }`
        );
    }
    if (!isObject(extensionOptions)) {
        throw new Error(`"extensions" should be an object: { ".ext": "language" }`);
    }
    const languages = { ...builtInLanguages, ...languageOptions };
    const extensions = new Map<string, string[]>();
    const isDefinedByUser = (name: string) => Object.hasOwn(languageOptions, name);
    for (const [name, definition] of Object.entries(languages)) {
        if (isDefinedByUser(name)) {
            validateLanguage(name, definition);
        }
        for (const extension of definition.extensions ?? []) {
            const names = extensions.get(extension) ?? [];
            // The languages of the user are used instead of the built-in languages
            const others = isDefinedByUser(name) ? names.filter(isDefinedByUser) : names;
            extensions.set(extension, [...others, name]);
        }
    }
    for (const [extension, name] of Object.entries(extensionOptions)) {
        if (name === false) {
            extensions.delete(extension);
        } else if (typeof name === "string" && Object.hasOwn(languages, name)) {
            extensions.set(extension, [name]);
        } else {
            throw new Error(
                `"extensions" has an unknown language: { "${extension}": ${JSON.stringify(
                    name
                )} }. Available: ${Object.keys(languages).join(", ")}`
            );
        }
    }
    return { languages, extensions };
};
