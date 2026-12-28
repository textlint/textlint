// LICENSE : MIT
"use strict";

import type { TextlintFixResult, TextlintMessage, TextlintPluginProcessor, TextlintSourceCode } from "@textlint/types";
import type { TxtNode } from "@textlint/ast-node-types";
import FixerTask from "../task/fixer-task.js";
import TaskRunner from "../task/task-runner.js";
import { TextlintKernelConstructorOptions } from "../textlint-kernel-interface.js";
import MessageProcessManager from "../messages/MessageProcessManager.js";
import { TextlintFilterRuleDescriptors, TextlintRuleDescriptors } from "../descriptor/index.js";
import { TextlintSourceCodeImpl } from "../context/TextlintSourceCodeImpl.js";
import _debug from "debug";
import { applyFixesToSourceCode } from "@textlint/source-code-fixer";
import { invariant } from "../util/invariant.js";
import { parseByPlugin } from "../util/parse-by-plugin.js";
import { profiler } from "../profile/profiler.js";
import { isTransformedText, removeFixFromMessages } from "../util/transformed-text.js";

const debug = _debug("textlint:fixer-processor");

export interface FixerProcessorProcessArgs {
    config: TextlintKernelConstructorOptions;
    configBaseDir?: string;
    ruleDescriptors: TextlintRuleDescriptors;
    filterRules: TextlintFilterRuleDescriptors;
    sourceCode: TextlintSourceCode;
    /**
     * The text given to textlint, before `preProcess` of the plugin.
     * It can have a BOM, and it can differ from the text of `sourceCode`.
     */
    originalText: string;
    /**
     * The result of `preProcess` for `originalText`
     */
    originalParseResult: { text: string; ast: TxtNode };
}

export default class FixerProcessor {
    private processor: TextlintPluginProcessor;
    private messageProcessManager: MessageProcessManager;
    private pluginId: string | undefined;

    /**
     * @param {Processor} processor
     * @param {MessageProcessManager} messageProcessManager
     * @param {string} [pluginId] the id of the plugin of the processor, for the profiler
     */
    constructor(processor: TextlintPluginProcessor, messageProcessManager: MessageProcessManager, pluginId?: string) {
        this.processor = processor;
        this.messageProcessManager = messageProcessManager;
        this.pluginId = pluginId;
    }

    /**
     * Run fixer process
     * @param {Config} config
     * @param {string} [configBaseDir]
     * @param {TextlintKernelRule[]} [rules]
     * @param {TextlintKernelFilterRule[]} [filterRules]
     * @param {SourceCode} sourceCode
     * @param {string} originalText
     * @param {{text: string, ast: TxtNode}} originalParseResult
     * @returns {Promise.<TextlintFixResult>}
     */
    async process({
        config,
        configBaseDir,
        ruleDescriptors,
        filterRules,
        sourceCode,
        originalText,
        originalParseResult
    }: FixerProcessorProcessArgs): Promise<TextlintFixResult> {
        invariant(sourceCode);
        const { preProcess, postProcess, supportsAutofix } = this.processor.processor(sourceCode.ext);
        // messages
        let resultFilePath = sourceCode.filePath;
        // applied fixing messages
        // Revert = Sequentially apply message to applied output
        // SourceCodeFixer.sequentiallyApplyFixes(fixedOutput, result.applyingMessages);
        const applyingMessages: TextlintMessage[] = [];
        // not applied fixing messages
        const remainingMessages: TextlintMessage[] = [];
        // original means original for applyingMessages and remainingMessages
        // pre-applyingMessages + remainingMessages
        const originalMessages: TextlintMessage[] = [];
        // apply fixes to sourceText sequentially
        // It starts from the original text, not from the text of the plugin, so the output is the original text if nothing is fixed.
        let sourceText = originalText;
        // The parse result of `sourceText`.
        // While the rules do not fix the text, the next rule uses the same AST, as the rules of a lint share an AST.
        // It is parsed again only after a rule fixed the text.
        let parseResult: { text: string; ast: TxtNode } | undefined = originalParseResult;
        for (const ruleDescriptor of ruleDescriptors.fixableDescriptors) {
            if (parseResult === undefined) {
                const parse = () =>
                    parseByPlugin({
                        preProcess,
                        sourceText,
                        filePath: sourceCode.filePath
                    });
                const newParseResult = profiler.enabled
                    ? await profiler.measureAsync("parse", this.pluginId, parse, sourceCode.filePath)
                    : await parse();
                if (newParseResult instanceof Error) {
                    // --fix can not report error as lint error
                    // Because fix's result has output content, It makes confuse user.
                    throw newParseResult;
                }
                parseResult = newParseResult;
            }
            // A text that the plugin transformed can not be written back to the original format, so it is not fixed.
            // It is checked for every rule, because a fix can change whether the plugin transforms the text.
            const isTransformed = isTransformedText(sourceText, parseResult.text);
            // A plugin that does not support fixes is not fixed either
            const removeFix = supportsAutofix === false || isTransformed;
            const newSourceCode = new TextlintSourceCodeImpl({
                // if the text is not transformed, it differs only in a BOM, and the BOM of the file is kept
                text: isTransformed ? parseResult.text : sourceText,
                ast: parseResult.ast,
                filePath: resultFilePath,
                ext: sourceCode.ext
            });
            // create new Task
            const task = new FixerTask({
                config,
                fixableRuleDescriptor: ruleDescriptor,
                filterRuleDescriptors: filterRules,
                sourceCode: newSourceCode,
                configBaseDir
            });

            const messages = await TaskRunner.process(task);
            const processMessages = async () => {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const result = await postProcess(messages as any, sourceCode.filePath);
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const processedMessages = this.messageProcessManager.process(result.messages as any);
                return {
                    messages: removeFix ? removeFixFromMessages(processedMessages) : processedMessages,
                    filePath: result.filePath ? result.filePath : `<Unknown{sourceCode.ext}>`
                };
            };
            const filteredResult = profiler.enabled
                ? await profiler.measureAsync("post-process", undefined, processMessages, sourceCode.filePath)
                : await processMessages();
            // TODO: should be removed resultFilePath
            resultFilePath = filteredResult.filePath;
            const applied = profiler.enabled
                ? profiler.measure(
                      "apply-fixes",
                      undefined,
                      () => applyFixesToSourceCode(newSourceCode, filteredResult.messages),
                      sourceCode.filePath
                  )
                : applyFixesToSourceCode(newSourceCode, filteredResult.messages);
            // add messages
            Array.prototype.push.apply(applyingMessages, applied.applyingMessages);
            Array.prototype.push.apply(remainingMessages, applied.remainingMessages);
            Array.prototype.push.apply(originalMessages, applied.messages);
            // if not fixed, still use current sourceText
            if (!applied.fixed) {
                continue;
            }
            // if fixed, use fixed text at next
            sourceText = applied.output;
            parseResult = undefined;
        }
        debug(`Finish Processing: ${resultFilePath}`);
        debug(`applyingMessages: ${applyingMessages.length}`);
        debug(`remainingMessages: ${remainingMessages.length}`);
        return {
            filePath: resultFilePath ? resultFilePath : `<Unknown{sourceCode.ext}>`,
            output: sourceText,
            messages: originalMessages,
            applyingMessages,
            remainingMessages
        };
    }
}
