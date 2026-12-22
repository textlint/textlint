// LICENSE : MIT
"use strict";
import { ASTNodeTypes } from "@textlint/ast-node-types";
import type { AnyTxtNode, TxtBreakNode, TxtDocumentNode, TxtNode, TxtStrNode } from "@textlint/ast-node-types";
import { parse } from "@textlint/markdown-to-ast";
import type { CommentTextBlock, ProseBlock } from "./comment-text.js";

/**
 * A line ending in a comment, with the markers of the comment until the text of the next line.
 * `value` is the line ending without the markers.
 */
export interface CommentBreakNode extends TxtBreakNode {
    readonly value: "\n";
}

const lineStartsOf = (text: string): number[] => {
    const starts = [0];
    const lineEnding = /\r\n|[\r\n]/g;
    while (lineEnding.exec(text) !== null) {
        starts.push(lineEnding.lastIndex);
    }
    return starts;
};

/**
 * Return the last index of `starts` whose value is less than or equal to `offset`
 */
const findIndex = (starts: readonly number[], offset: number): number => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
        const middle = (low + high + 1) >> 1;
        if (starts[middle] <= offset) {
            low = middle;
        } else {
            high = middle - 1;
        }
    }
    return low;
};

class AstBuilder {
    private lineStarts: number[];

    constructor(private text: string) {
        this.lineStarts = lineStartsOf(text);
    }

    private positionOf(offset: number) {
        const index = findIndex(this.lineStarts, offset);
        return { line: index + 1, column: offset - this.lineStarts[index] };
    }

    span(start: number, end: number): Pick<TxtNode, "raw" | "range" | "loc"> {
        return {
            raw: this.text.slice(start, end),
            range: [start, end],
            loc: { start: this.positionOf(start), end: this.positionOf(end) }
        };
    }

    /**
     * Parse the lines of the prose as Markdown, and move the nodes to the positions in the source code
     */
    parseProse({ lines }: ProseBlock): AnyTxtNode[] {
        const markdown = lines.map(({ start, end }) => this.text.slice(start, end)).join("\n");
        const starts: number[] = [];
        let offset = 0;
        for (const { start, end } of lines) {
            starts.push(offset);
            offset += end - start + 1;
        }
        const toSource = (index: number) => {
            const line = findIndex(starts, index);
            return lines[line].start + index - starts[line];
        };
        const convertStr = (node: TxtStrNode): AnyTxtNode[] => {
            const [start, end] = node.range;
            const values = node.value.split("\n");
            const raws = node.raw.split("\n");
            if (values.length === 1 || values.length !== raws.length) {
                return [{ ...node, ...this.span(toSource(start), toSource(end)) }];
            }
            const nodes: AnyTxtNode[] = [];
            let rawStart = start;
            let breakStart: number | undefined;
            values.forEach((value, index) => {
                const raw = raws[index];
                const leading = /^\s/.test(value) ? 0 : raw.length - raw.trimStart().length;
                const trailing = /\s$/.test(value) ? 0 : raw.length - Math.max(leading, raw.trimEnd().length);
                const strStart = toSource(rawStart + leading);
                const strEnd = toSource(rawStart + raw.length - trailing);
                if (breakStart !== undefined) {
                    const breakNode: CommentBreakNode = {
                        type: ASTNodeTypes.Break,
                        value: "\n",
                        ...this.span(breakStart, strStart)
                    };
                    nodes.push(breakNode);
                }
                if (value !== "") {
                    nodes.push({ type: ASTNodeTypes.Str, value, ...this.span(strStart, strEnd) });
                }
                breakStart = value !== "" ? strEnd : strStart;
                rawStart += raw.length + 1;
            });
            return nodes;
        };
        const convert = (node: AnyTxtNode): AnyTxtNode[] => {
            if (node.type === ASTNodeTypes.Str) {
                return convertStr(node as TxtStrNode);
            }
            const converted: Record<string, unknown> = {
                ...node,
                ...this.span(toSource(node.range[0]), toSource(node.range[1]))
            };
            if (node.type === ASTNodeTypes.Break) {
                converted.value = "\n";
            }
            if ("children" in node) {
                converted.children = (node.children as AnyTxtNode[]).flatMap(convert);
            }
            return [converted as unknown as AnyTxtNode];
        };
        return parse(markdown).children.flatMap(convert);
    }
}

/**
 * Create TxtAST of source code. It has only the prose of the comments.
 */
export const toAST = (text: string, blocks: CommentTextBlock[]): TxtDocumentNode => {
    const builder = new AstBuilder(text);
    const children = blocks.flatMap((block): AnyTxtNode[] => {
        if (block.type === "directive") {
            return [{ type: ASTNodeTypes.Comment, value: block.value, ...builder.span(block.start, block.end) }];
        }
        return builder.parseProse(block);
    });
    return {
        type: ASTNodeTypes.Document,
        children: children as unknown as TxtDocumentNode["children"],
        ...builder.span(0, text.length)
    };
};
