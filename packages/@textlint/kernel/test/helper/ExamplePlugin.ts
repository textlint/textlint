// MIT © 2017 azu
import type { TextlintMessage } from "../../src/index.js";
import type { TextlintPluginCreator, TextlintPluginProcessor } from "@textlint/types";
import { parse } from "@textlint/markdown-to-ast";

export interface ExampleProcessorOptions {
    testOption: string;
}

export interface CreatePluginOptions {
    extensions?: string[];
    /**
     * `supportsAutofix` of the processor
     */
    supportsAutofix?: boolean;
}

/**
 * Create Plugin stub
 * It spy the assigned argument.
 * It is compatible with markdown plugin by default.
 */
export const createPluginStub = (options?: CreatePluginOptions) => {
    let assignedOptions: undefined | Record<string, unknown>;
    let processorArgs: {
        extension: string;
    };
    let preProcessArgs: {
        text: string;
        filePath: string;
    };
    let postProcessArgs: {
        messages: TextlintMessage[];
        filePath?: string;
    };
    return {
        getOptions() {
            return assignedOptions;
        },
        getProcessorArgs() {
            return processorArgs;
        },
        getPreProcessArgs() {
            return preProcessArgs;
        },
        getPostProcessArgs() {
            return postProcessArgs;
        },
        /**
         * Return plugin module
         */
        get plugin(): TextlintPluginCreator {
            return {
                Processor: class MockExampleProcessor implements TextlintPluginProcessor {
                    availableExtensions() {
                        return (options && options.extensions) || [".md"];
                    }

                    constructor(public options?: Record<string, unknown>) {
                        assignedOptions = options;
                    }

                    processor(extension: string) {
                        processorArgs = { extension };
                        return {
                            supportsAutofix: options?.supportsAutofix,
                            preProcess(text: string, filePath: string) {
                                preProcessArgs = { text, filePath };
                                return parse(text);
                            },
                            postProcess(messages: TextlintMessage[], filePath: string) {
                                postProcessArgs = { messages, filePath };
                                return {
                                    messages,
                                    filePath: filePath || "unknown"
                                };
                            }
                        };
                    }
                }
            };
        }
    };
};
