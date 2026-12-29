// LICENSE : MIT
"use strict";
import { parseArgs } from "node:util";

type OptionDefinition = {
    option: string;
    alias?: string;
    type: "Boolean" | "String" | "path::String" | "[String]" | "[path::String]";
    description: string;
    default?: string | boolean;
    enum?: string[];
    example?: string;
};
type OptionParserConfig = {
    prepend: string;
    options: (OptionDefinition | { heading: string })[];
};

const HELP_NAME_WIDTH = 26;

const toCamelCase = (name: string) => name.replace(/-(\w)/g, (_, char: string) => char.toUpperCase());
const isList = (definition: OptionDefinition) => definition.type.startsWith("[");

/**
 * Split a command line string to arguments. Quoted text is one argument.
 * An escaped quote like `\"` does not start or end quoted text.
 */
const splitCommandLine = (commandLine: string): string[] => {
    const args = commandLine.match(/(?:\\["']|[^\s"']|"(?:\\"|[^"])*"|'(?:\\'|[^'])*')+/g) ?? [];
    return args.map((arg) =>
        arg.replace(
            /\\["']|"((?:\\"|[^"])*)"|'((?:\\'|[^'])*)'/g,
            (escapedQuote, double, single) => double ?? single ?? escapedQuote
        )
    );
};

/**
 * `a,b` and `[a, b]` are the list of `a` and `b`. A quoted item like `"a,b"` can include commas.
 */
const parseList = (value: string): string[] => {
    const items = value.replace(/^\[(.*)\]$/, "$1").match(/\s*(?:"[^"]*"|'[^']*')\s*(?=,|$)|[^,]+/g) ?? [];
    return items.map((item) => item.trim().replace(/^(["'])(.*)\1$/, "$2")).filter((item) => item !== "");
};

/**
 * `-f`, `--fix`, `--` and `-1` are not values, but a file name like `-2026.json` is a value
 */
const isOptionLike = (value: string): boolean => /^-(?:-|[a-zA-Z]|\d+$)/.test(value);

const parseBoolean = (value: string | undefined, name: string): boolean => {
    if (value === undefined || value === "true") {
        return true;
    }
    if (value === "false") {
        return false;
    }
    throw new Error(`Value "${value}" for '${name}' is not true or false.`);
};

const getEditDistance = (a: string, b: string): number => {
    let distances = Array.from({ length: b.length + 1 }, (_, index) => index);
    for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let j = 1; j <= b.length; j++) {
            const substitution = distances[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
            next.push(Math.min(substitution, distances[j] + 1, next[j - 1] + 1));
        }
        distances = next;
    }
    return distances[b.length];
};

export const createOptionParser = <Options>({ prepend, options }: OptionParserConfig) => {
    const definitions = options.filter((option): option is OptionDefinition => "option" in option);
    const definitionMap = new Map(definitions.map((definition) => [definition.option, definition]));

    const createInvalidOptionError = (rawName: string) => {
        const similar = definitions.find(({ option }) => getEditDistance(rawName.toLowerCase(), `--${option}`) <= 2);
        const suggestion = similar ? ` - perhaps you meant '--${similar.option}'?` : "";
        return new Error(`Invalid option '${rawName}'${suggestion}`);
    };

    return {
        /**
         * @param input `process.argv`, or a command line string without the command name
         */
        parse(input: string | string[]): Options {
            const { tokens, positionals } = parseArgs({
                args: typeof input === "string" ? splitCommandLine(input) : input.slice(2),
                options: Object.fromEntries(
                    definitions.map(({ option, alias, type }) => [
                        option,
                        { type: type === "Boolean" ? "boolean" : "string", ...(alias ? { short: alias } : {}) } as const
                    ])
                ),
                allowPositionals: true,
                // Values are validated below: the strict mode does not allow `--fix=true`
                strict: false,
                tokens: true
            });
            const result: Record<string, unknown> = { _: positionals };
            for (const definition of definitions) {
                if (definition.type === "Boolean") {
                    result[toCamelCase(definition.option)] = String(definition.default) === "true";
                } else if (definition.default !== undefined) {
                    result[toCamelCase(definition.option)] = definition.default;
                }
            }
            for (const token of tokens) {
                if (token.kind !== "option") {
                    continue;
                }
                const isNegated = !definitionMap.has(token.name) && token.name.startsWith("no-");
                const definition = definitionMap.get(isNegated ? token.name.slice("no-".length) : token.name);
                if (!definition) {
                    throw createInvalidOptionError(token.rawName);
                }
                const { option, type } = definition;
                const key = toCamelCase(option);
                if (type === "Boolean") {
                    result[key] = parseBoolean(token.value, option) !== isNegated;
                    continue;
                }
                if (isNegated) {
                    throw new Error(`Only use 'no-' prefix for Boolean options, not with '${option}'.`);
                }
                // `-f=json` is same with `-f json`
                const isShort = !token.rawName.startsWith("--");
                const value = isShort && token.inlineValue ? token.value.replace(/^=/, "") : token.value;
                if (value === undefined || (token.inlineValue ? value === "" : isOptionLike(value))) {
                    throw new Error(`Value for '${option}' of type '${type}' required.`);
                }
                if (definition.enum && !definition.enum.includes(value)) {
                    throw new Error(`Option ${option}: '${value}' not one of ${definition.enum.join(" or ")}.`);
                }
                if (isList(definition)) {
                    result[key] = [...((result[key] as string[] | undefined) ?? []), ...parseList(value)];
                } else {
                    result[key] = value;
                }
            }
            return result as Options;
        },

        generateHelp(): string {
            const lines = options.map((option) => {
                if ("heading" in option) {
                    return `\n${option.heading}:`;
                }
                const isDefaultTrue = option.type === "Boolean" && String(option.default) === "true";
                const name = [
                    option.alias ? `-${option.alias}, ` : "",
                    isDefaultTrue ? `--no-${option.option}` : `--${option.option}`,
                    option.type === "Boolean" ? "" : ` ${option.type}`
                ].join("");
                const description = [
                    option.description,
                    option.enum ? `either: ${option.enum.join(" or ")}` : "",
                    option.default && !isDefaultTrue ? `default: ${option.default}` : ""
                ]
                    .filter((text) => text !== "")
                    .join(" - ");
                return `  ${name.padEnd(HELP_NAME_WIDTH)}  ${description}`;
            });
            return [prepend, ...lines].join("\n");
        }
    };
};
