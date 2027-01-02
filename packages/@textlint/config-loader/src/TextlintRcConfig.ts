export type TextlintRcConfig = {
    plugins?:
        | string[]
        | {
              [index: string]: boolean | object;
          };
    filters?: {
        [index: string]: boolean | object;
    };
    rules?: {
        [index: string]: boolean | object;
    };
};
/**
 * Config for the files that match one of `files`
 */
export type TextlintRcConfigEntry = TextlintRcConfig & {
    /**
     * Glob patterns relative to the directory of the config file
     */
    files: string[];
};
/**
 * Content of a config file.
 * An object is for every file. In a list, the first entry that matches a file is used for the file.
 */
export type TextlintRcConfigRoot = TextlintRcConfig | TextlintRcConfigEntry[];
