// LICENSE : MIT
"use strict";
import type { LanguageDefinition, TokenStart } from "./languages.js";

/**
 * A comment in the source code. `[start, end)` is the comment with its markers.
 */
export type Comment = {
    type: "line" | "block";
    start: number;
    end: number;
    /** The range of the comment without its markers */
    contentStart: number;
    contentEnd: number;
    /** Texts that end the comment. A fix must not write them in the comment */
    terminators: string[];
};

type Token =
    | { type: "line" }
    | { type: "block"; end: string; nestedStart?: RegExp }
    | {
          type: "string";
          end: TokenStart | undefined;
          escape: TokenStart | false;
          multiline: boolean;
          interpolation?: [string, string];
      }
    | { type: "embedded"; end: TokenStart; language: string };

/**
 * `regExp` finds the next token. The number of its matched group is the index of `tokens`.
 */
type Lexer = {
    regExp: RegExp;
    tokens: Map<number, Token>;
    openGroup: number;
    closeGroup: number;
    closeText: string | undefined;
};

/**
 * Code or a string that the scanner is in.
 * Code is in a string by an interpolation, and a string is in code.
 */
type Frame =
    | { type: "code"; lexer: Lexer; depth: number; definition: LanguageDefinition }
    | { type: "string"; regExp: RegExp; interpolation?: [string, string]; definition: LanguageDefinition };

const LINE_ENDING = /[\r\n]/g;
// A heredoc without its end is not a heredoc. The number of the searches is limited to keep the time linear
const MAX_UNTERMINATED_HEREDOC = 100;

const escapeRegExp = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&");

const sourceOf = (start: TokenStart) => (typeof start === "string" ? escapeRegExp(start) : start.pattern);

/**
 * Count the groups in the source of a regular expression
 */
const countGroups = (source: string) => new RegExp(`${source}|`).exec("")!.length - 1;

/**
 * Shift the numbers of `\1` in the pattern, because the pattern is put after other groups
 */
const shiftBackReferences = (source: string, offset: number) =>
    source.replace(/\\(?:([1-9])|[^])/g, (all, number) => (number ? `\\${Number(number) + offset}` : all));

/**
 * Replace `$1` with the text of the group
 */
const expand = (text: string, groups: (string | undefined)[], toText = (value: string) => value) =>
    text.replace(/\$([1-9])/g, (_, number) => toText(groups[Number(number)] ?? ""));

const createLexer = (definition: LanguageDefinition, close?: { open?: string; close: TokenStart }): Lexer => {
    const sources: string[] = [];
    const tokens = new Map<number, Token>();
    let group = 1;
    const add = (start: TokenStart, token?: Token) => {
        const source = sourceOf(start);
        const index = group;
        sources.push(`(${shiftBackReferences(source, index)})`);
        if (token) {
            tokens.set(index, token);
        }
        group += 1 + countGroups(source);
        return index;
    };
    // The order is the priority of tokens at the same position
    const closeGroup = close ? add(close.close) : -1;
    const openGroup = close?.open ? add(close.open) : -1;
    for (const { start, end, language } of definition.embedded ?? []) {
        add(start, { type: "embedded", end, language });
    }
    for (const { start, end, nested } of definition.blockComments ?? []) {
        add(start, {
            type: "block",
            end,
            nestedStart: nested ? new RegExp(sourceOf(start), "m") : undefined
        });
    }
    for (const start of definition.lineComments ?? []) {
        add(start, { type: "line" });
    }
    for (const { start, end, escape = "\\", multiline = false, interpolation } of definition.strings ?? []) {
        add(start, { type: "string", end, escape, multiline, interpolation });
    }
    return {
        // A language without tokens matches nothing
        regExp: new RegExp(sources.join("|") || "(?!)", "gm"),
        tokens,
        openGroup,
        closeGroup,
        closeText: typeof close?.close === "string" ? close.close : undefined
    };
};

/**
 * Scan source code, and return the comments in it.
 * It does not parse the code. It finds comments, and skips the literals that can have characters like a comment.
 */
export class CommentScanner {
    private lexers = new Map<LanguageDefinition, Map<string, Lexer>>();

    constructor(private languages: Record<string, LanguageDefinition>) {}

    scan(text: string, definition: LanguageDefinition): Comment[] {
        const comments: Comment[] = [];
        const stack: Frame[] = [{ type: "code", lexer: this.lexerOf(definition), depth: 0, definition }];
        let unterminatedHeredoc = 0;
        let index = 0;
        let endOfLine = -1;
        while (index < text.length) {
            const frame = stack[stack.length - 1];
            if (frame.type === "string") {
                frame.regExp.lastIndex = index;
                const match = frame.regExp.exec(text);
                if (match === null) {
                    break;
                }
                index = match.index + match[0].length;
                if (match[1] !== undefined && frame.interpolation) {
                    const [open, close] = frame.interpolation;
                    // The start of the interpolation has the bracket that it closes: `${` and `}`
                    const bracket = open.slice(-close.length);
                    stack.push({
                        type: "code",
                        lexer: this.lexerOf(frame.definition, { open: bracket, close }),
                        depth: 0,
                        definition: frame.definition
                    });
                } else if (match[2] !== undefined) {
                    stack.pop();
                }
                continue;
            }
            const { lexer } = frame;
            lexer.regExp.lastIndex = index;
            const match = lexer.regExp.exec(text);
            if (match === null) {
                break;
            }
            const start = match.index;
            index = start + match[0].length;
            if (match[lexer.closeGroup] !== undefined) {
                if (frame.depth > 0) {
                    frame.depth--;
                } else {
                    stack.pop();
                }
                continue;
            }
            if (match[lexer.openGroup] !== undefined) {
                frame.depth++;
                continue;
            }
            let group = 1;
            let token: Token | undefined;
            for (; group < match.length; group++) {
                if (match[group] !== undefined && (token = lexer.tokens.get(group)) !== undefined) {
                    break;
                }
            }
            if (token === undefined) {
                break;
            }
            const groups = match.slice(group) as (string | undefined)[];
            if (token.type === "line") {
                if (endOfLine < index) {
                    endOfLine = this.endOfLine(text, index);
                }
                let end = endOfLine;
                const terminators: string[] = [];
                // `?>` ends PHP code even if it is in a line comment
                if (lexer.closeText !== undefined && lexer.openGroup === -1) {
                    terminators.push(lexer.closeText);
                    const close = text.slice(index, end).indexOf(lexer.closeText);
                    if (close !== -1) {
                        end = index + close;
                    }
                }
                comments.push({ type: "line", start, end, contentStart: index, contentEnd: end, terminators });
                index = end;
            } else if (token.type === "block") {
                const terminator = expand(token.end, groups);
                const contentEnd = this.endOfBlock(text, index, terminator, token.nestedStart);
                const end = Math.min(contentEnd + terminator.length, text.length);
                const terminators = [terminator];
                if (token.nestedStart) {
                    terminators.push(match[0]);
                }
                if (terminator === "-->") {
                    // XML does not allow `--` in a comment
                    terminators.push("--");
                }
                comments.push({ type: "block", start, end, contentStart: index, contentEnd, terminators });
                index = end;
            } else if (token.type === "embedded") {
                const embedded = this.languages[token.language];
                if (embedded) {
                    stack.push({
                        type: "code",
                        lexer: this.lexerOf(embedded, { close: token.end }),
                        depth: 0,
                        definition: embedded
                    });
                }
            } else if (token.end !== undefined) {
                const { end, escape, multiline, interpolation } = token;
                const endSource =
                    typeof end === "string"
                        ? escapeRegExp(expand(end, groups))
                        : expand(end.pattern, groups, escapeRegExp);
                if (typeof end !== "string" && /\$[1-9]/.test(end.pattern)) {
                    // heredoc
                    const endRegExp = new RegExp(endSource, "gm");
                    endRegExp.lastIndex = index;
                    if (unterminatedHeredoc >= MAX_UNTERMINATED_HEREDOC || !endRegExp.test(text)) {
                        unterminatedHeredoc++;
                        continue;
                    }
                }
                const alternatives = [
                    escape === false
                        ? "(?!)"
                        : typeof escape === "string"
                        ? `${escapeRegExp(escape)}(?:\\r\\n|[^])`
                        : escape.pattern,
                    interpolation ? `(${escapeRegExp(interpolation[0])})` : "((?!))",
                    multiline ? `(${endSource})` : `(${endSource}|(?=[\\r\\n]))`
                ];
                stack.push({
                    type: "string",
                    regExp: new RegExp(alternatives.join("|"), "gm"),
                    interpolation,
                    definition: frame.definition
                });
            }
        }
        return comments;
    }

    private lexerOf(definition: LanguageDefinition, close?: { open?: string; close: TokenStart }): Lexer {
        let lexers = this.lexers.get(definition);
        if (lexers === undefined) {
            lexers = new Map();
            this.lexers.set(definition, lexers);
        }
        const key = close ? JSON.stringify(close) : "";
        let lexer = lexers.get(key);
        if (lexer === undefined) {
            lexer = createLexer(definition, close);
            lexers.set(key, lexer);
        }
        return lexer;
    }

    private endOfLine(text: string, index: number): number {
        LINE_ENDING.lastIndex = index;
        const match = LINE_ENDING.exec(text);
        return match ? match.index : text.length;
    }

    /**
     * Return the start of the terminator. A comment without its terminator continues until the end of the text
     */
    private endOfBlock(text: string, index: number, terminator: string, nestedStart?: RegExp): number {
        if (nestedStart === undefined) {
            const end = text.indexOf(terminator, index);
            return end === -1 ? text.length : end;
        }
        const regExp = new RegExp(`(${escapeRegExp(terminator)})|${nestedStart.source}`, "gm");
        regExp.lastIndex = index;
        let depth = 0;
        let match: RegExpExecArray | null;
        while ((match = regExp.exec(text)) !== null) {
            if (match[1] === undefined) {
                depth++;
            } else if (depth === 0) {
                return match.index;
            } else {
                depth--;
            }
        }
        return text.length;
    }
}
