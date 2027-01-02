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
    /**
     * Additional rule directories, the same as the `--rulesdir` CLI option.
     * A relative path is resolved from the directory of the config file.
     */
    rulesDirs?: string | string[];
};
