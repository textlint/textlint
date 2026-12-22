// LICENSE : MIT
"use strict";
import type { Comment } from "./scanner.js";

/**
 * A line of prose in a comment. `[start, end)` does not have the markers and the decoration of the comment.
 * An empty line has the same `start` and `end`.
 */
export type ProseLine = {
    start: number;
    end: number;
};

/**
 * Consecutive lines that are read as one document.
 * It is from one block comment, or from line comments on consecutive lines.
 */
export type ProseBlock = {
    type: "prose";
    lines: ProseLine[];
    /** The first comment of the lines */
    comment: Comment;
};

/**
 * `textlint-disable` and `textlint-enable`
 */
export type DirectiveBlock = {
    type: "directive";
    start: number;
    end: number;
    value: string;
};

export type CommentTextBlock = ProseBlock | DirectiveBlock;

const TEXTLINT_DIRECTIVE = /^\s*textlint-(?:disable|enable)\b/;

/**
 * Comments that other tools read. They are not prose
 */
const TOOL_DIRECTIVE = new RegExp(
    [
        // JavaScript and TypeScript
        "(?:eslint|oxlint|tslint|stylelint|prettier|biome|deno-lint|deno-fmt|dprint)-\\w",
        "(?:jshint|jslint|jscs|tslint|eslint|globals?)(?::| \\w+:)",
        "@(?:ts-\\w|flow\\b|jsx\\w*\\b|vitest-environment|jest-environment)",
        "(?:istanbul|c8|v8|node:coverage) (?:ignore|disable|enable)",
        "[#@]__\\w+__",
        "[#@] ?source(?:MappingURL|URL)=",
        "webpack[A-Z]\\w+:",
        "@vite-ignore",
        "<reference |<amd-",
        // Python
        "(?:noqa|nosec|nosemgrep)\\b",
        "type: ?ignore",
        "(?:pylint|mypy|pyright|ruff|flake8|isort|fmt|yapf|pragma|pytype):",
        "-\\*-.*-\\*-",
        "(?:en)?coding[:=]",
        // Go, C, C++
        "(?:go|lint|line|export|extern) ?:\\w|\\+build |nolint\\b|NOLINT|clang-(?:format|tidy) ",
        // the others
        "(?:rubocop|standard|steep|swiftlint|swift-format|luacheck|phpcs|credo|checkov|codespell|cspell|spell-checker|hadolint|yamllint|renovate|sorbet|typed|frozen_string_literal|solhint-\\w+|ktlint-\\w+):?",
        "shellcheck \\w+=|syntax ?= ?docker|escape ?=|yaml-language-server:|tflint-ignore|terraform-docs|noinspection |\\$schema",
        "#?(?:region|endregion)\\b",
        "SPDX-",
        "(?:vim?|ex): ?(?:set?\\b|\\w+=)"
    ]
        .map((source) => `(?:${source})`)
        .join("|"),
    "y"
);

/**
 * License notices are not the prose of the project, and they must not be changed
 */
const LICENSE_NOTICE =
    /\bcopyright\s+(?:\(c\)|©|\d{4})|\(c\) ?(?:copyright )?\d{4}|\blicensed under\b|\bpermission is hereby granted\b|\bredistribution and use in source\b|\bfull copyright and license information\b/i;

/**
 * Lines that are longer than this are only trimmed.
 * The patterns for lines are not linear for every text, so the limit bounds their time
 */
const MAX_LINE_LENGTH = 1000;

/** A line that has only symbols, such as `=======` */
const isRule = (text: string) => /^[^\p{L}\p{N}`]{3,}$/u.test(text) && !/^[~|]/.test(text);
const isUnderline = (text: string) => /^(?:-{3,}|={3,})$/.test(text);

/**
 * Commented-out code. Only lines that prose does not look like are code
 */
const CODE_LINES = [
    // `}`, `foo = bar;`, `if (foo) {`
    /^[{}()[\];,\s]+$/,
    /(?:[()=[\]<>.:"'$]|->|\b(?:break|continue|return|else)\b).*[;{}]$|^(?:break|continue|return);$|^(?:try|do|else|finally|begin)\b.*\{$/,
    // `foo(bar)`, `foo.bar(baz),`
    /^[\w$.:>@-]+\([^()]*(?:\([^()]*\)[^()]*)*\)[;,:]?$/,
    // `foo = bar`, `const foo = bar`, `foo => bar`
    /^(?:(?:const|let|var|auto|int|char|bool|static|final|local|my|export) )?(?:[\w$.*&]+ )?[\w$.:[\]'"]+(?: (?:[-+*/%|&^:.]?=|=>|<-) \S.*|[-+*/%|&^:.]?=\S+|:?=)$/,
    // `import foo from "bar"`, `#include <foo>`
    /^(?:import|from|require|include|using|use) .*["'<>:]$|^#\s?(?:include|define|if|ifdef|ifndef|endif|import)\b/,
    /^(?:if|for|while|switch|elif|else if|elsif) ?\(.*\)$/
];
const isCode = (text: string) => {
    const code = text
        .replace(/\s*(?:\/\/|\/\*).*$/, "")
        .replace(/"[^"]*"|'[^']*'/g, '""')
        .trim();
    if (code === "") {
        return false;
    }
    // Words in the other scripts are prose: `NULL=the default` in Japanese
    if (/\P{ASCII}/u.test(code) && !/[;{}]$/.test(code)) {
        return false;
    }
    return CODE_LINES.some((pattern) => pattern.test(code));
};
/** Examples of a REPL. They continue until an empty line */
const REPL_LINE = /^(?:>>>|iex(?:\(\d+\))?>|irb>|julia>|\$|=>) /;

/** The start of a code block of Markdown */
const FENCE = /^(`{3,}(?=[^`]*$)|~{3,})/;
const isFenceEnd = (text: string) => /^(?:`+|~+)$/.test(text);

const isSpace = (char: string | undefined) => char === " " || char === "\t";

/**
 * Tags of documentation comments, such as JSDoc, Javadoc, Doxygen, PHPDoc, and YARD
 */
const DOC_TAG = /^[@\\]([a-zA-Z][\w-]*)(?:\[[\w,]+\])?(?=[\s{]|$)/;
const TAGS_WITH_NAME =
    /^(?:param|tparam|arg|argument|property|prop|property-read|property-write|template|typeparam|typedef|callback|throws?|exception|raises?|retval|field|option|yieldparam|method|ingroup|defgroup|class|struct|enum|fn|def|file|name|namespace|module|function|group)$/;
/** The text of the tags is not prose */
const TAGS_WITHOUT_PROSE =
    /^(?:examples?|see|keywords|export|rdname|family|inheritParams|aliases|noRd|link|author|version|since|license|licence|copyright|type|implements|extends|augments|mixes|memberof|requires|import|satisfies|this|default|defaultvalue|kind|code|verbatim|uses|covers|coversDefaultClass|dataProvider|package|category|mixin|method|phpstan-\w+|psalm-\w+)$/;

/** Tags of XML documentation comments and HTML in Javadoc at the edge of a line */
const LEADING_TAG = /^<(\/?)([a-zA-Z][\w:.-]*)(?:\s[^<>]*)?\/?>/;
const TRAILING_TAG = /<\/?([a-zA-Z][\w:.-]*)(?:\s[^<>]*)?\/?>$/;
/**
 * Only the tags of blocks separate prose. The others, such as `<b>` and `<c>`, are a part of a sentence, and Markdown reads them
 */
const BLOCK_TAG =
    /^(?:p|para|div|[uod]l|li|dt|dd|table|thead|tbody|t[rdh]|h[1-6]|hr|br|blockquote|pre|code|summary|remarks|returns|param|typeparam|value|exception|permission|example|list|listheader|item|term|description|response)$/i;
/** The content of the tags is code */
const CODE_TAG = /^(?:pre|code|example)$/i;

/**
 * Skip `{type}`. The type can have brackets
 */
const skipBraces = (text: string, index: number): number => {
    let depth = 0;
    for (let i = index; i < text.length; i++) {
        if (text[i] === "{") {
            depth++;
        } else if (text[i] === "}" && --depth === 0) {
            return i + 1;
        }
    }
    return text.length;
};

const TAGS_WITH_TYPE = /^(?:returns?|var|yields?|yieldreturn)$/;
const TYPE_NAME =
    /[\\|<>[\]{}]|^\??(?:void|string|int|integer|float|double|bool|boolean|array|object|mixed|null|self|static|callable|iterable|never|number|true|false)$/;

/**
 * Return the length of the type at the start of the text, or 0. The type is not in braces in PHPDoc, LuaDoc, and YARD
 */
const lengthOfType = (text: string): number => {
    let depth = 0;
    let index = 0;
    for (; index < text.length; index++) {
        const char = text[index];
        if (/[<[{(]/.test(char)) {
            depth++;
        } else if (/[>\]})]/.test(char)) {
            depth--;
        } else if (depth <= 0 && /\s/.test(char)) {
            break;
        }
    }
    const token = text.slice(0, index);
    const isOnlyToken = index === text.length && /^[\x21-\x7e]+$/.test(token);
    return isOnlyToken || TYPE_NAME.test(token) ? index : 0;
};

/**
 * Return the length of the tag, its type, and its name: `@param {string} name - `
 */
const lengthOfDocTag = (text: string, tagLength: number, tag: string): number => {
    let index = tagLength;
    const skip = (pattern: RegExp) => {
        const match = pattern.exec(text.slice(index));
        index += match ? match[0].length : 0;
    };
    skip(/^\s+/);
    if (text[index] === "{") {
        index = skipBraces(text, index);
        skip(/^\s+/);
    }
    if (TAGS_WITH_TYPE.test(tag)) {
        index += lengthOfType(text.slice(index));
        skip(/^\s+(?:\$\w+\s*)?/);
    } else if (TAGS_WITH_NAME.test(tag)) {
        // PHPDoc: `@param string $name`
        skip(/^(?:\S+\s+)?&?(?:\.\.\.)?\$\w+|^\[[^\]]*\]|^[\x21-\x7e]+(?=\s|$)/);
        skip(/^\s+/);
        skip(/^[-:–—]\s+/);
    }
    return index;
};

export class CommentTextReader {
    constructor(private text: string) {}

    /**
     * Convert comments to blocks of lines without the markers
     */
    read(comments: Comment[]): CommentTextBlock[] {
        const blocks: CommentTextBlock[] = [];
        let group: { comments: Comment[]; column: number; isTrailing: boolean } | undefined;
        const flush = () => {
            if (group) {
                blocks.push(...this.toProse(this.linesOfLineComments(group.comments), group.comments[0]));
                group = undefined;
            }
        };
        let lineStart = 0;
        let previousStart = 0;
        for (const comment of comments) {
            lineStart = this.lineStartOf(comment.start, previousStart) ?? lineStart;
            previousStart = comment.start;
            const content = this.text.slice(comment.contentStart, comment.contentEnd);
            // Shebang
            if (comment.start === 0 && this.text.startsWith("#!")) {
                continue;
            }
            if (TEXTLINT_DIRECTIVE.test(content)) {
                flush();
                blocks.push({ type: "directive", start: comment.start, end: comment.end, value: content });
                continue;
            }
            if (comment.type === "block") {
                flush();
                blocks.push(...this.toProse(this.linesOfBlockComment(comment), comment));
                continue;
            }
            const column = comment.start - lineStart;
            const isTrailing = !this.isBlank(lineStart, comment.start);
            const last = group?.comments[group.comments.length - 1];
            const isContinued =
                group !== undefined &&
                last !== undefined &&
                !isTrailing &&
                /^(?:\r\n|\r|\n)[^\S\r\n]*$/.test(this.text.slice(last.end, comment.start)) &&
                this.markerOf(last) === this.markerOf(comment) &&
                (!group.isTrailing || group.column === column);
            if (group && isContinued) {
                group.comments.push(comment);
            } else {
                flush();
                group = { comments: [comment], column, isTrailing };
            }
        }
        flush();
        return blocks;
    }

    /**
     * Return the start of the line of `index`, or undefined if the line starts before `limit`
     */
    private lineStartOf(index: number, limit: number): number | undefined {
        while (index > limit && this.text[index - 1] !== "\n" && this.text[index - 1] !== "\r") {
            index--;
        }
        return index > limit ? index : undefined;
    }

    private isBlank(start: number, end: number) {
        while (start < end && isSpace(this.text[start])) {
            start++;
        }
        return start === end;
    }

    /**
     * The marker with the character of documentation comments: `//`, `///`, and `//!` are different
     */
    private markerOf(comment: Comment) {
        return this.text.slice(comment.start, this.skipMarker(comment));
    }

    /**
     * Skip the rest of the marker: `/` of `///`, `!` of `//!`, `*` of `/**`
     */
    private skipMarker(comment: Comment): number {
        const { text } = this;
        const { contentStart, contentEnd } = comment;
        const last = text[contentStart - 1];
        let index = contentStart;
        if (last !== undefined && /[^\w\s]/.test(last)) {
            while (index < contentEnd && text[index] === last) {
                index++;
            }
        }
        const match = /^[!<|^':*]{1,2}(?=\s|$)/.exec(text.slice(index, Math.min(index + 3, contentEnd)));
        return match ? index + match[0].length : index;
    }

    private linesOfLineComments(comments: Comment[]): ProseLine[] {
        return comments.map((comment) => ({ start: this.skipMarker(comment), end: comment.contentEnd }));
    }

    private linesOfBlockComment(comment: Comment): ProseLine[] {
        const { text } = this;
        const lines: ProseLine[] = [];
        const { contentStart, contentEnd } = comment;
        let start = this.skipMarker(comment);
        for (const { index, 0: lineEnding } of text.slice(contentStart, contentEnd).matchAll(/\r\n|[\r\n]/g)) {
            const end = contentStart + index;
            lines.push({ start: Math.min(start, end), end });
            start = end + lineEnding.length;
        }
        lines.push({ start: Math.min(start, contentEnd), end: contentEnd });
        // ` * ` at the start of lines is a decoration when every line has it. If not, it is a list
        const rest = lines.slice(1).filter(({ start, end }) => text.slice(start, end).trim() !== "");
        const decoration = /^[ \t]*\*+(?=\s|$)|^[ \t]*\|(?=\s|$)/;
        if (rest.length > 0 && rest.every(({ start, end }) => decoration.test(text.slice(start, end)))) {
            for (const line of rest) {
                line.start += decoration.exec(text.slice(line.start, line.end))![0].length;
            }
        }
        // The first line has no indent of the comment
        const first = lines[0];
        while (first.start < first.end && isSpace(text[first.start])) {
            first.start++;
        }
        return lines;
    }

    /**
     * Remove what is not prose, and split the lines into blocks
     */
    private toProse(lines: ProseLine[], comment: Comment): ProseBlock[] {
        const { text } = this;
        lines = this.dedent(this.withoutLicense(lines));
        const blocks: ProseBlock[] = [];
        let current: ProseLine[] = [];
        const flush = () => {
            if (current.some(({ start, end }) => start < end)) {
                blocks.push({ type: "prose", lines: this.dedent(current), comment });
            }
            current = [];
        };
        const empty = (line: ProseLine) => current.push({ start: line.end, end: line.end });
        // `tag`: the next documentation tag, `empty`: an empty line, or the name of the element that is closed
        /** Add the line without the decoration and the tags at its end */
        const pushProse = ({ start, end }: ProseLine) => {
            const line = { start, end };
            const trimEnd = () => {
                line.end = line.start + text.slice(line.start, line.end).trimEnd().length;
            };
            trimEnd();
            for (;;) {
                const tag = TRAILING_TAG.exec(text.slice(line.start, line.end));
                if (!tag || !BLOCK_TAG.test(tag[1]) || CODE_TAG.test(tag[1])) {
                    break;
                }
                line.end -= tag[0].length;
                trimEnd();
            }
            // `---- title ----`, and `* box *`
            const decorated = /^(\s*)([-=*#~+/_])\2{2,}\s*(.*?)\s*\2*$/.exec(text.slice(line.start, line.end));
            if (decorated && decorated[3] !== "") {
                line.start += text.slice(line.start, line.end).indexOf(decorated[3]);
                line.end = line.start + decorated[3].length;
            }
            const box = /\s+(?:[*#|]+|[-/;%]{2,})$/.exec(text.slice(line.start, line.end));
            if (box) {
                line.end -= box[0].length;
            }
            current.push(line);
        };
        /**
         * Add the line. Tags of blocks separate it: `<p>a</p> <p>b</p>` is `a` and `b`.
         * Return the name of the tag if the line starts code that continues on the next lines
         */
        const pushSeparatedByTags = ({ start, end }: ProseLine): string | undefined => {
            for (;;) {
                const lineText = text.slice(start, end);
                const content = lineText.trimStart();
                const tag = LEADING_TAG.exec(content);
                if (!tag || !BLOCK_TAG.test(tag[2])) {
                    break;
                }
                const isOpening = tag[1] === "";
                const name = tag[2].toLowerCase();
                const closeStart = isOpening ? content.toLowerCase().indexOf(`</${name}>`) : -1;
                const isCode = CODE_TAG.test(name);
                if (isCode && closeStart !== -1) {
                    // `<code>a</code> is b` is a sentence
                    break;
                }
                flush();
                const contentStart = end - content.length;
                start = contentStart + tag[0].length;
                if (isOpening && isCode) {
                    return name;
                }
                if (closeStart !== -1) {
                    pushSeparatedByTags({ start, end: contentStart + closeStart });
                    flush();
                    start = contentStart + closeStart;
                }
            }
            pushProse({ start, end });
            return undefined;
        };
        // The marker of the code block of Markdown that the line is in
        let fence: string | undefined;
        let skippingUntil: "tag" | "empty" | (string & {}) | undefined;
        lines.forEach((original) => {
            const line = { ...original };
            const trimEnd = () => {
                line.end = line.start + text.slice(line.start, line.end).trimEnd().length;
            };
            const indentOf = () => {
                const lineText = text.slice(line.start, line.end);
                return lineText.length - lineText.trimStart().length;
            };
            trimEnd();
            const content = text.slice(line.start, line.end).trim();
            if (content.length > MAX_LINE_LENGTH) {
                if (skippingUntil === undefined) {
                    current.push(line);
                }
                return;
            }
            const docTag = fence === undefined ? DOC_TAG.exec(content) : null;
            if ((skippingUntil === "tag" && docTag) || (skippingUntil === "empty" && content === "")) {
                skippingUntil = undefined;
            }
            if (skippingUntil !== undefined) {
                if (skippingUntil !== "tag" && content.toLowerCase().includes(`</${skippingUntil}>`)) {
                    skippingUntil = undefined;
                }
                empty(line);
                return;
            }
            // The lines of a code block are code, and Markdown reads them as they are
            if (fence !== undefined) {
                if (content.startsWith(fence) && isFenceEnd(content)) {
                    fence = undefined;
                }
                current.push(line);
                return;
            }
            fence = FENCE.exec(content)?.[1];
            if (fence !== undefined) {
                current.push(line);
                return;
            }
            if (REPL_LINE.test(content)) {
                skippingUntil = "empty";
                empty(line);
                return;
            }
            TOOL_DIRECTIVE.lastIndex = 0;
            if (TOOL_DIRECTIVE.test(content) || isCode(content)) {
                empty(line);
                return;
            }
            if (isRule(content)) {
                // `Title` and `-----` are a header when the title has one line
                const isTitle = (l: ProseLine | undefined) => l !== undefined && l.start < l.end;
                const isHeader = isTitle(current[current.length - 1]) && !isTitle(current[current.length - 2]);
                if (!(isUnderline(content) && isHeader)) {
                    empty(line);
                    return;
                }
            }
            if (docTag) {
                flush();
                line.start += indentOf();
                line.start += lengthOfDocTag(content, docTag[0].length, docTag[1]);
                line.start = Math.min(line.start, line.end);
                if (TAGS_WITHOUT_PROSE.test(docTag[1])) {
                    skippingUntil = "tag";
                    return;
                }
                if (line.start < line.end) {
                    current.push(line);
                }
                return;
            }
            skippingUntil = pushSeparatedByTags(line);
        });
        flush();
        return blocks;
    }

    /**
     * Remove the license notice. It continues from its paragraph to the end of the comment
     */
    private withoutLicense(lines: ProseLine[]): ProseLine[] {
        const { text } = this;
        const textOf = ({ start, end }: ProseLine) => text.slice(start, end);
        let index = lines.findIndex((line) => LICENSE_NOTICE.test(textOf(line).slice(0, MAX_LINE_LENGTH)));
        if (index === -1) {
            return lines;
        }
        while (index > 0 && textOf(lines[index - 1]).trim() !== "") {
            index--;
        }
        return lines.slice(0, index);
    }

    /**
     * Remove the common indent of the lines
     */
    private dedent(lines: ProseLine[]): ProseLine[] {
        const { text } = this;
        const indentOf = ({ start, end }: ProseLine) => {
            let index = start;
            while (index < end && isSpace(text[index])) {
                index++;
            }
            return index - start;
        };
        // The first line of `/* text` has no indent, so it is not compared with the others
        const [first, ...rest] = lines;
        if (first === undefined) {
            return lines;
        }
        const indents = rest.filter(({ start, end }) => start < end).map(indentOf);
        const indent = indents.length > 0 ? Math.min(...indents) : 0;
        return [
            { start: first.start + indentOf(first), end: first.end },
            ...rest.map(({ start, end }) => ({ start: Math.min(start + indent, end), end }))
        ];
    }
}
