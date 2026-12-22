// LICENSE : MIT
"use strict";
import type { TextlintMessage, TextlintMessageFixCommand } from "@textlint/types";
import type { CommentTextBlock, ProseBlock, ProseLine } from "./comment-text.js";

type ProseTarget = { block: ProseBlock; line: ProseLine };

const count = (text: string, search: string) => text.split(search).length - 1;

/**
 * Apply fixes to the text in the same order as textlint: from the end, without the fixes that overlap
 */
const applyFixes = (text: string, offset: number, fixes: TextlintMessageFixCommand[]) => {
    const sorted = fixes.slice().sort((a, b) => b.range[1] - a.range[1] || b.range[0] - a.range[0]);
    let result = text;
    let last = Infinity;
    for (const { range, text: fixText } of sorted) {
        if (range[1] <= last) {
            result = result.slice(0, range[0] - offset) + fixText + result.slice(range[1] - offset);
            last = range[0];
        }
    }
    return result;
};

/**
 * Return true if the comment ends at the same place after the fixes of the line
 */
const isCommentKept = (text: string, { block, line }: ProseTarget, fixes: TextlintMessageFixCommand[]) => {
    const { terminators, contentStart } = block.comment;
    // The text around the line can make a new terminator with the fixed text
    const around = Math.max(0, ...terminators.map((terminator) => terminator.length));
    const start = Math.max(contentStart, line.start - around);
    const original = text.slice(start, line.end + around);
    const fixed = applyFixes(original, start, fixes);
    return terminators.every(
        (terminator) =>
            count(original, terminator) === count(fixed, terminator) &&
            (!original.includes(terminator) ||
                original.length - original.indexOf(terminator) === fixed.length - fixed.indexOf(terminator))
    );
};

/**
 * Select the fixes that change only the prose of one line, and that do not change the end of the comment.
 * Other fixes can break the code around the comment.
 */
const selectSafeFixes = (
    text: string,
    blocks: CommentTextBlock[],
    fixes: TextlintMessageFixCommand[]
): Set<TextlintMessageFixCommand> => {
    // Lines are in the order of the text, and they do not overlap
    const targets = blocks.flatMap((block): ProseTarget[] =>
        block.type === "prose" ? block.lines.map((line) => ({ block, line })) : []
    );
    const findTarget = ([start, end]: readonly [number, number]) => {
        let low = 0;
        let high = targets.length - 1;
        while (low < high) {
            const middle = (low + high) >> 1;
            if (targets[middle].line.end < end) {
                low = middle + 1;
            } else {
                high = middle;
            }
        }
        const target = targets[low];
        return target && target.line.start <= start && end <= target.line.end ? target : undefined;
    };
    const fixesOfTargets = new Map<ProseTarget, TextlintMessageFixCommand[]>();
    for (const fix of fixes) {
        const target = findTarget(fix.range);
        if (target === undefined || /[\r\n]/.test(fix.text)) {
            continue;
        }
        // `\` at the end of a line continues the comment to the next line in C
        if (fix.range[1] === target.line.end && fix.text.endsWith("\\")) {
            continue;
        }
        if (isCommentKept(text, target, [fix])) {
            const targetFixes = fixesOfTargets.get(target);
            if (targetFixes) {
                targetFixes.push(fix);
            } else {
                fixesOfTargets.set(target, [fix]);
            }
        }
    }
    // Fixes that are safe alone can make a terminator together
    return new Set(
        [...fixesOfTargets].flatMap(([target, targetFixes]) =>
            isCommentKept(text, target, targetFixes) ? targetFixes : []
        )
    );
};

/**
 * Remove the fixes that are not safe. The messages are kept
 */
export const removeUnsafeFixes = (
    text: string,
    blocks: CommentTextBlock[],
    messages: TextlintMessage[]
): TextlintMessage[] => {
    const safeFixes = selectSafeFixes(
        text,
        blocks,
        messages.flatMap(({ fix }) => (fix ? [fix] : []))
    );
    return messages.map((message) => {
        const { fix, suggestions, ...rest } = message;
        return {
            ...rest,
            ...(fix && safeFixes.has(fix) ? { fix } : {}),
            // A suggestion is applied alone
            ...(suggestions
                ? {
                      suggestions: suggestions.filter(
                          (suggestion) =>
                              !suggestion.fix || selectSafeFixes(text, blocks, [suggestion.fix]).has(suggestion.fix)
                      )
                  }
                : {})
        } as TextlintMessage;
    });
};
