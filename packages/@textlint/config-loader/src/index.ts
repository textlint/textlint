export {
    loadConfig,
    loadRawConfig,
    loadPackagesFromRawConfig,
    TextlintConfigLoaderOptions,
    TextlintConfigLoaderRawResult,
    TextlintLintConfigLoaderResult,
    TextlintLoadPackagesFromRawConfigOptions,
    TextlintLoadPackagesFromRawConfigResult
} from "./config-loader.js";
export { TextlintRcConfig, TextlintRcConfigEntry, TextlintRcConfigRoot } from "./TextlintRcConfig.js";
export {
    TextlintConfigDescriptor,
    TextlintConfigDescriptorEntry,
    TextlintConfigFilterRule,
    TextlintConfigPlugin,
    TextlintConfigRule,
    TextlintConfigRulePreset
} from "./TextlintConfigDescriptor.js";
export { isPerFileConfig } from "./config-entries.js";

export { isTextlintRulePresetCreator, isTextlintRuleModule, isTextlintFilterRuleModule } from "./is.js";
