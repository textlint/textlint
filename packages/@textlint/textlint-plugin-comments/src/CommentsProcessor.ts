// LICENSE : MIT
"use strict";
import type {
    TextlintMessage,
    TextlintPluginOptions,
    TextlintPluginPostProcessResult,
    TextlintPluginPreProcessResult,
    TextlintPluginProcessor
} from "@textlint/types";
import { CommentTextReader, type CommentTextBlock } from "./comment-text.js";
import { removeUnsafeFixes } from "./fix.js";
import type { LanguageDefinition } from "./languages.js";
import { createLanguageTable, type LanguageTable } from "./options.js";
import { CommentScanner } from "./scanner.js";
import { toAST } from "./to-ast.js";

const BOM = 0xfeff;

export class CommentsProcessor implements TextlintPluginProcessor {
    private table: LanguageTable;
    private scanner: CommentScanner;
    // `postProcess` receives only messages, so the result of the last `preProcess` is kept to check their fixes.
    // The kernel creates a processor for each text
    private parsed: { text: string; blocks: CommentTextBlock[] } | undefined;

    constructor(options: TextlintPluginOptions = {}) {
        this.table = createLanguageTable(options);
        this.scanner = new CommentScanner(this.table.languages);
    }

    availableExtensions() {
        return [...this.table.extensions.keys()];
    }

    processor(ext: string): {
        preProcess: (text: string, filePath?: string) => TextlintPluginPreProcessResult;
        postProcess: (messages: TextlintMessage[], filePath?: string) => TextlintPluginPostProcessResult;
    } {
        return {
            preProcess: (input: string) => {
                const text = input.charCodeAt(0) === BOM ? input.slice(1) : input;
                const comments = this.scanner.scan(text, this.findLanguage(ext, text));
                const blocks = new CommentTextReader(text).read(comments);
                this.parsed = { text, blocks };
                return toAST(text, blocks);
            },
            postProcess: (messages, filePath) => ({
                messages: this.parsed ? removeUnsafeFixes(this.parsed.text, this.parsed.blocks, messages) : messages,
                filePath: filePath ?? "<comments>"
            })
        };
    }

    private findLanguage(ext: string, text: string): LanguageDefinition {
        const candidates = (this.table.extensions.get(ext) ?? []).map((name) => this.table.languages[name]);
        const language =
            candidates.find(({ detect }) => detect !== undefined && new RegExp(detect, "m").test(text)) ??
            candidates.find(({ detect }) => detect === undefined) ??
            candidates[0];
        if (language === undefined) {
            throw new Error(`No language is defined for "${ext}". Add it to the "extensions" option of the plugin`);
        }
        return language;
    }
}
