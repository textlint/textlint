// LICENSE : MIT
"use strict";

/**
 * A place where a token starts.
 * Either a literal text, or `{ pattern }` that is the source of a regular expression with the `m` flag.
 * A pattern with a lookbehind for spaces starts with a lookahead for its first character, such as `(?=#)(?<=^[ \t]*)#`.
 * Without it, the lookbehind runs at every character, and long spaces take quadratic time.
 */
export type TokenStart = string | { pattern: string };

/**
 * A comment that continues until the end of the line.
 */
export type LineCommentDefinition = TokenStart;

/**
 * A comment that continues until `end`.
 */
export type BlockCommentDefinition = {
    start: TokenStart;
    /**
     * A literal text. `$1` is the text that the first group of `start.pattern` matched
     */
    end: string;
    /**
     * `true` if the comment can have the same comment in it
     */
    nested?: boolean;
};

/**
 * A part of code that is not a comment, but can have characters that look like a comment.
 * For example, a string literal, a regular expression literal, or a character literal.
 */
export type StringDefinition = {
    start: TokenStart;
    /**
     * A literal text, or a pattern. `$1` is the text that the first group of `start.pattern` matched.
     * If it is not defined, `start.pattern` matches the whole literal
     */
    end?: TokenStart;
    /**
     * The character that escapes the next character, or `{ pattern }` of the whole escape sequence. Default: `\`.
     * `false` if the literal has no escape
     */
    escape?: TokenStart | false;
    /**
     * `true` if the literal can have line endings. If it is `false`, the literal ends at the end of the line
     */
    multiline?: boolean;
    /**
     * Code in the literal: `[start, end]`. For example, `["${", "}"]`
     */
    interpolation?: [start: string, end: string];
};

/**
 * Code of another language in the code
 */
export type EmbeddedDefinition = {
    start: TokenStart;
    end: TokenStart;
    language: string;
};

export type LanguageDefinition = {
    /**
     * File extensions with the first dot, and file names like `Dockerfile`
     */
    extensions?: string[];
    /**
     * The source of a regular expression with the `m` flag.
     * When languages have the same extension, the language whose `detect` matches the text is used,
     * and the language without `detect` is used if nothing matches
     */
    detect?: string;
    lineComments?: LineCommentDefinition[];
    blockComments?: BlockCommentDefinition[];
    strings?: StringDefinition[];
    embedded?: EmbeddedDefinition[];
};

const p = (regExp: RegExp) => ({ pattern: regExp.source });

// Strings
const DOUBLE: StringDefinition = { start: '"', end: '"' };
const SINGLE: StringDefinition = { start: "'", end: "'" };
const DOUBLE_LINES: StringDefinition = { start: '"', end: '"', multiline: true };
const SINGLE_LINES: StringDefinition = { start: "'", end: "'", multiline: true };
// A quote in the string is written as two quotes: `'it''s'`. It is the same as two strings for the scanner
const DOUBLE_NO_ESCAPE: StringDefinition = { start: '"', end: '"', escape: false };
const SINGLE_NO_ESCAPE: StringDefinition = { start: "'", end: "'", escape: false };
const DOUBLE_NO_ESCAPE_LINES: StringDefinition = { start: '"', end: '"', escape: false, multiline: true };
const SINGLE_NO_ESCAPE_LINES: StringDefinition = { start: "'", end: "'", escape: false, multiline: true };
const TRIPLE_DOUBLE: StringDefinition = { start: '"""', end: '"""', multiline: true };
const TRIPLE_SINGLE: StringDefinition = { start: "'''", end: "'''", multiline: true };
const BACKTICK_RAW: StringDefinition = { start: "`", end: "`", escape: false, multiline: true };
// A character literal. A single `'` is not a string in languages that use it for a lifetime, a type variable, or a symbol
const CHARACTER: StringDefinition = { start: p(/'(?:\\[^\n][^'\n]{0,10}|[^\\'\n]{1,2})'/) };
// `/` after a value is a division, and `/` in the other places starts a regular expression
const REGEXP_PRECEDING_WORDS = "return|typeof|case|in|of|do|else|void|delete|throw|new|and|or|not|if|unless|when|then";
const SLASH_REGEXP: StringDefinition = {
    start: {
        // `</` is a closing tag of JSX
        pattern: `(?=\\/)(?<!<)(?<=(?:^|[=(,:;!&|?{}[+\\-*~%^<>]|\\b(?:${REGEXP_PRECEDING_WORDS}))[ \\t]*)\\/(?![*/ =])(?:\\\\.|\\[(?:\\\\.|[^\\]\\\\\\n]){0,500}\\]|[^/\\\\\\n[]){1,1000}\\/`
    }
};
// <<EOF, <<-EOF, <<~EOF, <<'EOF', <<"EOF"
const HEREDOC: StringDefinition = {
    start: p(/<<[-~]?[ \t]*\\?(["']?)([A-Za-z_]\w*)\1(?![\w(])/),
    end: { pattern: "^[ \\t]*$2[ \\t]*;?$" },
    escape: false,
    multiline: true
};

// %w[a b], %(text), %|text|
const PERCENT_STRINGS: StringDefinition[] = [
    { start: p(/%[qQwWiIrx]?\{/), end: "}", multiline: true, interpolation: ["#{", "}"] },
    { start: p(/%[qQwWiIrx]?\(/), end: ")", multiline: true, interpolation: ["#{", "}"] },
    { start: p(/%[qQwWiIrx]?\[/), end: "]", multiline: true, interpolation: ["#{", "}"] },
    { start: p(/%[qQwWiIrx]([|!/])/), end: "$1", multiline: true, interpolation: ["#{", "}"] }
];

/** `https://` in the text of JSX is not a comment */
const SCRIPT_LINE: LineCommentDefinition = p(/(?<!\bhttps?:)\/\//);

// Comments
const C_BLOCK: BlockCommentDefinition = { start: "/*", end: "*/" };
const C_BLOCK_NESTED: BlockCommentDefinition = { start: "/*", end: "*/", nested: true };
const ML_BLOCK: BlockCommentDefinition = { start: { pattern: "\\(\\*(?!\\))" }, end: "*)", nested: true };
const XML_BLOCK: BlockCommentDefinition = { start: "<!--", end: "-->" };
// `#` in a word is not a comment: `foo#bar`, `$#`, `${#name}`
const WORD_HASH: LineCommentDefinition = p(/(?<=^|[\s;|&()])#/);

const SQL: LanguageDefinition = {
    extensions: [".sql", ".pls", ".pks", ".pkb", ".plsql", ".tsql", ".psql", ".ddl"],
    lineComments: ["--"],
    blockComments: [C_BLOCK_NESTED],
    strings: [
        // PostgreSQL: a function body in $$ is code that has comments, and the others are strings
        { start: p(/(?<=\b[eE])'/), end: "'", multiline: true },
        SINGLE_NO_ESCAPE_LINES,
        DOUBLE_NO_ESCAPE
    ]
};

/**
 * Definitions of the built-in languages.
 * They have the same format as the `languages` option.
 */
export const languages: Record<string, LanguageDefinition> = {
    abap: {
        extensions: [".abap"],
        lineComments: [p(/^\*/), '"'],
        strings: [SINGLE_NO_ESCAPE, BACKTICK_RAW, { start: "|", end: "|", interpolation: ["{", "}"] }]
    },
    ada: {
        extensions: [".ada", ".adb", ".ads"],
        lineComments: ["--"],
        strings: [CHARACTER, DOUBLE_NO_ESCAPE]
    },
    assembly: {
        // `#` and `@` are operands in some assemblers, so they are a comment only after a space
        extensions: [".s", ".S"],
        lineComments: ["//", ";", p(/(?<=^|\s)[#@](?=[\s#@]|$)/)],
        blockComments: [C_BLOCK],
        strings: [CHARACTER, DOUBLE]
    },
    nasm: {
        extensions: [".asm", ".nasm"],
        lineComments: [";"],
        strings: [SINGLE_NO_ESCAPE, DOUBLE_NO_ESCAPE, { start: "`", end: "`" }]
    },
    awk: {
        extensions: [".awk"],
        lineComments: ["#"],
        strings: [DOUBLE, SLASH_REGEXP]
    },
    batch: {
        extensions: [".bat", ".cmd"],
        lineComments: [p(/(?=[rR:])(?<=(?:^|[&(])[ \t]*@?)(?:[rR][eE][mM](?=\s|$)|::)/)]
    },
    c: {
        extensions: [".c", ".h"],
        lineComments: ["//"],
        blockComments: [C_BLOCK],
        strings: [DOUBLE, { start: p(/(?<![0-9a-fA-F])'/), end: "'" }]
    },
    clojure: {
        extensions: [".clj", ".cljs", ".cljc", ".edn"],
        lineComments: [";"],
        strings: [{ start: p(/\\[^\s]/) }, DOUBLE_LINES]
    },
    cmake: {
        extensions: [".cmake"],
        lineComments: ["#"],
        blockComments: [{ start: p(/#\[(=*)\[/), end: "]$1]" }],
        strings: [{ start: p(/\[(=*)\[/), end: "]$1]", escape: false, multiline: true }, DOUBLE_LINES]
    },
    cobol: {
        extensions: [".cob", ".cbl", ".cpy", ".cobol"],
        lineComments: [p(/(?<=^.{6})[*/]/), "*>"],
        strings: [SINGLE_NO_ESCAPE, DOUBLE_NO_ESCAPE]
    },
    coffeescript: {
        extensions: [".coffee", ".cson"],
        lineComments: ["#"],
        blockComments: [{ start: p(/###(?!#)/), end: "###" }],
        strings: [
            { ...TRIPLE_DOUBLE, interpolation: ["#{", "}"] },
            TRIPLE_SINGLE,
            { start: "///", end: "///", multiline: true, interpolation: ["#{", "}"] },
            { ...DOUBLE_LINES, interpolation: ["#{", "}"] },
            SINGLE_LINES,
            SLASH_REGEXP
        ]
    },
    cpp: {
        extensions: [
            ".cc",
            ".cpp",
            ".cxx",
            ".c++",
            ".hh",
            ".hpp",
            ".hxx",
            ".h++",
            ".inl",
            ".ipp",
            ".ino",
            // CUDA, Metal, and shaders have the same comments and strings
            ".cu",
            ".cuh",
            ".metal",
            ".glsl",
            ".vert",
            ".frag",
            ".comp",
            ".hlsl",
            ".fx",
            ".cl"
        ],
        lineComments: ["//"],
        blockComments: [C_BLOCK],
        strings: [
            { start: p(/\bu?8?[RLU]?R"([^()\\\s]{0,16})\(/), end: ')$1"', escape: false, multiline: true },
            DOUBLE,
            { start: p(/(?<![0-9a-fA-F])'/), end: "'" }
        ]
    },
    crystal: {
        extensions: [".cr"],
        lineComments: ["#"],
        strings: [
            HEREDOC,
            CHARACTER,
            ...PERCENT_STRINGS,
            { ...DOUBLE_LINES, interpolation: ["#{", "}"] },
            { start: "`", end: "`", multiline: true, interpolation: ["#{", "}"] },
            SLASH_REGEXP
        ]
    },
    csharp: {
        extensions: [".cs", ".csx"],
        lineComments: ["//"],
        blockComments: [C_BLOCK],
        strings: [
            { start: p(/("{3,})/), end: "$1", escape: false, multiline: true },
            { start: p(/\$@"|@\$"/), end: '"', escape: p(/""/), multiline: true, interpolation: ["{", "}"] },
            { start: '@"', end: '"', escape: p(/""/), multiline: true },
            { start: '$"', end: '"', interpolation: ["{", "}"] },
            DOUBLE,
            CHARACTER
        ]
    },
    css: {
        extensions: [".css"],
        blockComments: [C_BLOCK],
        strings: [{ start: p(/\burl\([ \t]*(?!["'\s])[^()\n]*\)/) }, DOUBLE, SINGLE]
    },
    d: {
        extensions: [".d", ".di"],
        lineComments: ["//"],
        blockComments: [{ start: "/+", end: "+/", nested: true }, C_BLOCK],
        strings: [{ start: p(/\br"/), end: '"', escape: false, multiline: true }, BACKTICK_RAW, DOUBLE_LINES, CHARACTER]
    },
    dart: {
        extensions: [".dart"],
        lineComments: ["//"],
        blockComments: [C_BLOCK_NESTED],
        strings: [
            { start: p(/\br("""|'''|"|')/), end: "$1", escape: false, multiline: true },
            { ...TRIPLE_DOUBLE, interpolation: ["${", "}"] },
            { ...TRIPLE_SINGLE, interpolation: ["${", "}"] },
            { ...DOUBLE, interpolation: ["${", "}"] },
            { ...SINGLE, interpolation: ["${", "}"] }
        ]
    },
    dockerfile: {
        extensions: ["Dockerfile", "Containerfile", ".dockerfile"],
        lineComments: [p(/(?=#)(?<=^[ \t]*)#/)]
    },
    elixir: {
        extensions: [".ex", ".exs"],
        lineComments: ["#"],
        blockComments: [{ start: p(/(?=""")(?<=@(?:doc|moduledoc|typedoc|shortdoc)[ \t]+(?:~[sS])?)"""/), end: '"""' }],
        strings: [
            { start: p(/\?\\?[^\s\\]/) },
            { ...TRIPLE_DOUBLE, interpolation: ["#{", "}"] },
            TRIPLE_SINGLE,
            { start: p(/~[a-zA-Z]+([/|"'])/), end: "$1" },
            { ...DOUBLE_LINES, interpolation: ["#{", "}"] },
            SINGLE_LINES
        ]
    },
    elm: {
        extensions: [".elm"],
        lineComments: ["--"],
        blockComments: [{ start: "{-", end: "-}", nested: true }],
        strings: [TRIPLE_DOUBLE, DOUBLE, CHARACTER]
    },
    erlang: {
        extensions: [".erl", ".hrl"],
        lineComments: ["%"],
        strings: [{ start: p(/\$(?:\\.|[^\\\s])/) }, TRIPLE_DOUBLE, DOUBLE_LINES, SINGLE]
    },
    fortran: {
        extensions: [".f90", ".f95", ".f03", ".f08"],
        lineComments: ["!"],
        strings: [SINGLE_NO_ESCAPE, DOUBLE_NO_ESCAPE]
    },
    "fortran-fixed": {
        extensions: [".f", ".for", ".f77", ".ftn"],
        lineComments: [p(/^[Cc*]/), "!"],
        strings: [SINGLE_NO_ESCAPE, DOUBLE_NO_ESCAPE]
    },
    foxpro: {
        extensions: [".prg"],
        lineComments: [p(/(?=\*)(?<=^[ \t]*)\*/), "&&"],
        strings: [SINGLE_NO_ESCAPE, DOUBLE_NO_ESCAPE]
    },
    fsharp: {
        extensions: [".fs", ".fsi", ".fsx"],
        lineComments: ["//"],
        blockComments: [ML_BLOCK],
        strings: [
            { ...TRIPLE_DOUBLE, escape: false },
            { start: p(/\$?@\$?"/), end: '"', escape: p(/""/), multiline: true },
            DOUBLE_LINES,
            CHARACTER
        ]
    },
    gdscript: {
        extensions: [".gd"],
        lineComments: ["#"],
        strings: [TRIPLE_DOUBLE, TRIPLE_SINGLE, DOUBLE_LINES, SINGLE_LINES]
    },
    go: {
        extensions: [".go"],
        lineComments: ["//"],
        blockComments: [C_BLOCK],
        strings: [BACKTICK_RAW, DOUBLE, CHARACTER]
    },
    graphql: {
        extensions: [".graphql", ".gql"],
        lineComments: ["#"],
        blockComments: [{ start: '"""', end: '"""' }],
        strings: [DOUBLE]
    },
    groovy: {
        extensions: [".groovy", ".gradle", ".gvy", "Jenkinsfile"],
        lineComments: ["//"],
        blockComments: [C_BLOCK],
        strings: [
            { ...TRIPLE_DOUBLE, interpolation: ["${", "}"] },
            TRIPLE_SINGLE,
            { ...DOUBLE, interpolation: ["${", "}"] },
            SINGLE,
            SLASH_REGEXP
        ]
    },
    haskell: {
        extensions: [".hs", ".hsc"],
        // `-->` and `|--` are operators
        lineComments: [p(/(?<![!#$%&*+./<=>?@\\^|~:-])--+(?![!#$%&*+./<=>?@\\^|~:])/)],
        blockComments: [{ start: p(/\{-(?!#)/), end: "-}", nested: true }],
        strings: [DOUBLE_LINES, CHARACTER]
    },
    hcl: {
        extensions: [".tf", ".tfvars", ".hcl", ".nomad"],
        lineComments: ["#", "//"],
        blockComments: [C_BLOCK],
        strings: [HEREDOC, { ...DOUBLE, interpolation: ["${", "}"] }]
    },
    ini: {
        extensions: [
            ".ini",
            ".cfg",
            ".conf",
            ".properties",
            ".editorconfig",
            ".env",
            ".gitignore",
            ".gitattributes",
            ".dockerignore"
        ],
        lineComments: [p(/(?=[#;])(?<=^[ \t]*)[#;]/)]
    },
    java: {
        extensions: [".java"],
        lineComments: ["//"],
        blockComments: [C_BLOCK],
        strings: [TRIPLE_DOUBLE, DOUBLE, CHARACTER]
    },
    javascript: {
        extensions: [".js", ".mjs", ".cjs", ".jsx"],
        lineComments: [SCRIPT_LINE],
        blockComments: [C_BLOCK],
        strings: [SLASH_REGEXP, DOUBLE, SINGLE, { start: "`", end: "`", multiline: true, interpolation: ["${", "}"] }]
    },
    json: {
        extensions: [".json", ".jsonc", ".json5"],
        lineComments: ["//"],
        blockComments: [C_BLOCK],
        strings: [DOUBLE, SINGLE]
    },
    jsonnet: {
        extensions: [".jsonnet", ".libsonnet"],
        lineComments: ["//", "#"],
        blockComments: [C_BLOCK],
        strings: [{ start: "|||", end: "|||", escape: false, multiline: true }, DOUBLE_LINES, SINGLE_LINES]
    },
    julia: {
        extensions: [".jl"],
        lineComments: ["#"],
        blockComments: [{ start: "#=", end: "=#", nested: true }],
        strings: [
            { ...TRIPLE_DOUBLE, interpolation: ["$(", ")"] },
            { ...DOUBLE_LINES, interpolation: ["$(", ")"] },
            CHARACTER
        ]
    },
    kotlin: {
        extensions: [".kt", ".kts"],
        lineComments: ["//"],
        blockComments: [C_BLOCK_NESTED],
        strings: [
            { ...TRIPLE_DOUBLE, escape: false, interpolation: ["${", "}"] },
            { ...DOUBLE, interpolation: ["${", "}"] },
            CHARACTER
        ]
    },
    less: {
        extensions: [".less"],
        lineComments: ["//"],
        blockComments: [C_BLOCK],
        strings: [{ start: p(/\burl\([ \t]*(?!["'\s])[^()\n]*\)/) }, DOUBLE, SINGLE]
    },
    lisp: {
        extensions: [".lisp", ".lsp", ".cl", ".asd", ".el", ".scm", ".ss", ".sld", ".rkt"],
        lineComments: [";"],
        blockComments: [{ start: "#|", end: "|#", nested: true }],
        strings: [{ start: p(/[#?]\\./) }, DOUBLE_LINES]
    },
    lua: {
        extensions: [".lua", ".luau", ".rockspec"],
        lineComments: ["--"],
        blockComments: [{ start: p(/--\[(=*)\[/), end: "]$1]" }],
        strings: [{ start: p(/\[(=*)\[/), end: "]$1]", escape: false, multiline: true }, DOUBLE, SINGLE]
    },
    make: {
        extensions: [".mk", ".mak", "Makefile", "makefile", "GNUmakefile"],
        lineComments: [p(/(?<=^|\s|@)#/)]
    },
    matlab: {
        extensions: [".m"],
        lineComments: ["%", p(/(?=#)(?<=^[ \t]*)#/)],
        blockComments: [{ start: p(/(?=%)(?<=^[ \t]*)%\{(?=[ \t]*\r?$)/), end: "%}" }],
        // `'` after a value is a transpose
        strings: [{ start: p(/(?<![\w)\]}.'])'/), end: "'", escape: p(/''/) }, DOUBLE_NO_ESCAPE]
    },
    nim: {
        extensions: [".nim", ".nims", ".nimble"],
        lineComments: ["#"],
        blockComments: [
            { start: "##[", end: "]##", nested: true },
            { start: "#[", end: "]#", nested: true }
        ],
        strings: [
            { ...TRIPLE_DOUBLE, escape: false },
            { start: p(/\b[a-zA-Z]\w*"/), end: '"', escape: false },
            DOUBLE,
            CHARACTER
        ]
    },
    nix: {
        extensions: [".nix"],
        lineComments: ["#"],
        blockComments: [C_BLOCK],
        strings: [
            // `''$`, `'''`, and `''\` are escapes
            { start: "''", end: "''", escape: p(/''[$'\\]/), multiline: true, interpolation: ["${", "}"] },
            { ...DOUBLE_LINES, interpolation: ["${", "}"] }
        ]
    },
    "objective-c": {
        extensions: [".mm", ".m"],
        detect: "^[ \\t]*(?:#(?:import|include)\\b|@(?:interface|implementation|protocol|import|class)\\b)",
        lineComments: ["//"],
        blockComments: [C_BLOCK],
        strings: [DOUBLE, SINGLE]
    },
    ocaml: {
        extensions: [".ml", ".mli", ".mll", ".mly", ".sml", ".sig"],
        blockComments: [ML_BLOCK],
        strings: [{ start: p(/\{([a-z_]*)\|/), end: "|$1}", escape: false, multiline: true }, DOUBLE_LINES, CHARACTER]
    },
    pascal: {
        extensions: [".pas", ".pp", ".dpr", ".dpk", ".lpr"],
        lineComments: ["//"],
        // `{$` is a compiler directive
        blockComments: [
            { start: p(/\{(?!\$)/), end: "}" },
            { start: p(/\(\*(?!\$)/), end: "*)" }
        ],
        strings: [{ start: p(/\{\$[^{}]*\}/) }, SINGLE_NO_ESCAPE]
    },
    perl: {
        extensions: [".pl", ".pm", ".t", ".psgi"],
        lineComments: [p(/(?<=^|[\s;{}(),])#/)],
        strings: [
            // POD is a document format that has its own markup
            { start: p(/^=[a-zA-Z]/), end: { pattern: "^=cut\\b.*$" }, escape: false, multiline: true },
            { start: p(/^__(?:END|DATA)__$/), end: { pattern: "$(?![\\s\\S])" }, escape: false, multiline: true },
            HEREDOC,
            { start: p(/\b(?:q[qwrx]?|m)\{/), end: "}", multiline: true },
            { start: p(/\b(?:q[qwrx]?|m)\(/), end: ")", multiline: true },
            { start: p(/\b(?:q[qwrx]?|m)([/!|#])/), end: "$1", multiline: true },
            { start: p(/(?=\/)(?<=\b(?:split|grep|map|join)[ \t(]*)\/(?:\\.|[^/\\\n])+\//) },
            { start: p(/\b(?:s|tr|y)([/!|#])(?:\\.|(?!\1)[^\\\n])*\1/), end: "$1" },
            DOUBLE_LINES,
            SINGLE_LINES,
            SLASH_REGEXP
        ]
    },
    php: {
        extensions: [".php", ".phtml", ".ctp"],
        blockComments: [XML_BLOCK],
        embedded: [{ start: p(/<\?(?:php\b|=)/), end: "?>", language: "php-code" }]
    },
    "php-code": {
        // `#[` is an attribute
        lineComments: ["//", p(/#(?!\[)/)],
        blockComments: [C_BLOCK],
        strings: [
            {
                start: p(/<<<[ \t]*(["']?)([A-Za-z_]\w*)\1/),
                end: { pattern: "^[ \\t]*$2\\b" },
                escape: false,
                multiline: true
            },
            DOUBLE_LINES,
            SINGLE_LINES
        ]
    },
    powershell: {
        extensions: [".ps1", ".psm1", ".psd1"],
        lineComments: [p(/(?<=^|[\s;{}(),])#/)],
        blockComments: [{ start: "<#", end: "#>" }],
        strings: [
            { start: p(/@"[ \t]*$/), end: { pattern: '^"@' }, escape: false, multiline: true },
            { start: p(/@'[ \t]*$/), end: { pattern: "^'@" }, escape: false, multiline: true },
            { start: '"', end: '"', escape: "`", multiline: true, interpolation: ["$(", ")"] },
            SINGLE_NO_ESCAPE_LINES
        ]
    },
    prolog: {
        extensions: [".prolog", ".plt", ".pl"],
        detect: "^[ \\t]*:-",
        lineComments: ["%"],
        blockComments: [C_BLOCK],
        strings: [{ start: p(/\b0'(?:\\.|''|[^\\])/) }, DOUBLE, SINGLE]
    },
    protobuf: {
        extensions: [".proto"],
        lineComments: ["//"],
        blockComments: [C_BLOCK],
        strings: [DOUBLE, SINGLE]
    },
    purescript: {
        extensions: [".purs"],
        lineComments: [p(/(?<![!#$%&*+./<=>?@\\^|~:-])--+(?![!#$%&*+./<=>?@\\^|~:])/)],
        blockComments: [{ start: "{-", end: "-}", nested: true }],
        strings: [TRIPLE_DOUBLE, DOUBLE_LINES, CHARACTER]
    },
    python: {
        extensions: [".py", ".pyi", ".pyw", ".bzl", ".star", "BUILD", "WORKSPACE", ".bazel", "SConstruct", "Snakefile"],
        lineComments: ["#"],
        // A docstring is a string at the start of a statement
        blockComments: [
            { start: p(/(?=[rRuU]?""")(?<=^[ \t]*)(?<![(,=[{+\\]\s*)[rRuU]?"""/), end: '"""' },
            { start: p(/(?=[rRuU]?''')(?<=^[ \t]*)(?<![(,=[{+\\]\s*)[rRuU]?'''/), end: "'''" }
        ],
        strings: [TRIPLE_DOUBLE, TRIPLE_SINGLE, DOUBLE, SINGLE]
    },
    r: {
        extensions: [".r", ".R"],
        lineComments: ["#"],
        strings: [
            { start: p(/\b[rR]"(-*)\(/), end: ')$1"', escape: false, multiline: true },
            DOUBLE_LINES,
            SINGLE_LINES,
            BACKTICK_RAW
        ]
    },
    ruby: {
        extensions: [
            ".rb",
            ".rake",
            ".gemspec",
            ".ru",
            ".podspec",
            "Gemfile",
            "Rakefile",
            "Podfile",
            "Vagrantfile",
            "Brewfile",
            "Fastfile"
        ],
        lineComments: [p(/(?<=^|[\s;{}(),|\])])#/)],
        blockComments: [{ start: p(/^=begin\b/), end: "\n=end" }],
        strings: [
            { start: p(/^__END__$/), end: { pattern: "$(?![\\s\\S])" }, escape: false, multiline: true },
            HEREDOC,
            { start: p(/(?<![\w)\]])\?\\?[^\s\\](?!\w)/) },
            ...PERCENT_STRINGS,
            { ...DOUBLE_LINES, interpolation: ["#{", "}"] },
            { start: "`", end: "`", multiline: true, interpolation: ["#{", "}"] },
            SINGLE_LINES,
            SLASH_REGEXP
        ]
    },
    rust: {
        extensions: [".rs"],
        lineComments: ["//"],
        blockComments: [C_BLOCK_NESTED],
        strings: [{ start: p(/\bb?c?r(#*)"/), end: '"$1', escape: false, multiline: true }, DOUBLE_LINES, CHARACTER]
    },
    sas: {
        extensions: [".sas"],
        blockComments: [C_BLOCK, { start: p(/(?=[%*])(?<=(?:^|;)[ \t]*)%?\*/), end: ";" }],
        strings: [SINGLE_NO_ESCAPE_LINES, DOUBLE_NO_ESCAPE_LINES]
    },
    scala: {
        extensions: [".scala", ".sbt", ".sc"],
        lineComments: ["//"],
        blockComments: [C_BLOCK_NESTED],
        strings: [
            { ...TRIPLE_DOUBLE, escape: false, interpolation: ["${", "}"] },
            { ...DOUBLE, interpolation: ["${", "}"] },
            CHARACTER
        ]
    },
    scss: {
        extensions: [".scss", ".sass"],
        lineComments: [p(/(?<!:)\/\//)],
        blockComments: [C_BLOCK],
        strings: [{ start: p(/\burl\([ \t]*(?!["'\s])[^()\n]*\)/) }, DOUBLE, SINGLE]
    },
    shell: {
        extensions: [
            ".sh",
            ".bash",
            ".zsh",
            ".ksh",
            ".fish",
            ".bats",
            ".bashrc",
            ".zshrc",
            ".bash_profile",
            ".profile"
        ],
        lineComments: [WORD_HASH],
        strings: [
            { start: p(/\\./) },
            HEREDOC,
            { start: "$'", end: "'", multiline: true },
            { ...DOUBLE_LINES, interpolation: ["$(", ")"] },
            SINGLE_NO_ESCAPE_LINES
        ]
    },
    solidity: {
        extensions: [".sol"],
        lineComments: ["//"],
        blockComments: [C_BLOCK],
        strings: [DOUBLE, SINGLE]
    },
    sql: SQL,
    svelte: {
        extensions: [".svelte"],
        blockComments: [XML_BLOCK],
        embedded: [
            { start: p(/<script\b[^<>]*>/), end: "</script>", language: "typescript" },
            { start: p(/<style\b[^<>]*>/), end: "</style>", language: "scss" }
        ]
    },
    swift: {
        extensions: [".swift"],
        lineComments: ["//"],
        blockComments: [C_BLOCK_NESTED],
        strings: [
            { start: p(/(#{1,16})("""|")/), end: "$2$1", escape: false, multiline: true },
            { ...TRIPLE_DOUBLE, interpolation: ["\\(", ")"] },
            { ...DOUBLE, interpolation: ["\\(", ")"] }
        ]
    },
    tcl: {
        extensions: [".tcl", ".tk"],
        lineComments: [p(/(?=#)(?<=(?:^|[;{])[ \t]*)#/)],
        strings: [{ start: p(/\\./) }]
    },
    toml: {
        extensions: [".toml"],
        lineComments: ["#"],
        strings: [TRIPLE_DOUBLE, { ...TRIPLE_SINGLE, escape: false }, DOUBLE, SINGLE_NO_ESCAPE]
    },
    typescript: {
        extensions: [".ts", ".mts", ".cts", ".tsx"],
        lineComments: [SCRIPT_LINE],
        blockComments: [C_BLOCK],
        strings: [SLASH_REGEXP, DOUBLE, SINGLE, { start: "`", end: "`", multiline: true, interpolation: ["${", "}"] }]
    },
    verilog: {
        extensions: [".v", ".vh", ".sv", ".svh"],
        lineComments: ["//"],
        blockComments: [C_BLOCK],
        strings: [DOUBLE]
    },
    vhdl: {
        extensions: [".vhd", ".vhdl"],
        lineComments: ["--"],
        blockComments: [C_BLOCK],
        strings: [CHARACTER, DOUBLE_NO_ESCAPE]
    },
    vim: {
        extensions: [".vim", ".vimrc"],
        // `"` in the other places can be a string
        lineComments: [p(/(?=")(?<=^[ \t]*)"/)]
    },
    "visual-basic": {
        extensions: [".vb", ".vbs", ".bas", ".frm"],
        lineComments: ["'", p(/(?=[rR])(?<=(?:^|:)[ \t]*)[rR][eE][mM](?=\s|$)/)],
        strings: [DOUBLE_NO_ESCAPE]
    },
    vue: {
        extensions: [".vue"],
        blockComments: [XML_BLOCK],
        embedded: [
            { start: p(/<script\b[^<>]*>/), end: "</script>", language: "typescript" },
            { start: p(/<style\b[^<>]*>/), end: "</style>", language: "scss" }
        ]
    },
    wolfram: {
        extensions: [".wl", ".wls"],
        blockComments: [ML_BLOCK],
        strings: [DOUBLE_LINES]
    },
    xml: {
        extensions: [
            ".xml",
            ".xsl",
            ".xslt",
            ".xsd",
            ".svg",
            ".plist",
            ".csproj",
            ".vbproj",
            ".fsproj",
            ".props",
            ".targets",
            ".resx"
        ],
        blockComments: [XML_BLOCK],
        strings: [{ start: "<![CDATA[", end: "]]>", escape: false, multiline: true }]
    },
    xojo: {
        extensions: [".xojo_code", ".xojo_window"],
        lineComments: ["'", "//", p(/(?=[rR])(?<=^[ \t]*)[rR][eE][mM](?=\s|$)/)],
        strings: [DOUBLE_NO_ESCAPE]
    },
    yaml: {
        extensions: [".yml", ".yaml"],
        lineComments: [p(/(?<=^|\s)#/)],
        strings: [
            // A block scalar is a string, so `#` in it is not a comment
            {
                start: p(
                    /(?=[|>])(?<=^( *)(?:\S.{0,200}[ \t])?)[|>][-+\d]*[ \t]*(?:\r?\n(?:\1[ \t]+\S.*|[ \t]*(?=\r?\n)))+/
                )
            },
            { start: p(/(?=")(?<=(?:^|[:\-,[{])[ \t]*)"/), end: '"', multiline: true },
            { start: p(/(?=')(?<=(?:^|[:\-,[{])[ \t]*)'/), end: "'", escape: false, multiline: true }
        ]
    },
    zig: {
        extensions: [".zig", ".zon"],
        lineComments: ["//"],
        strings: [{ start: p(/\\\\.*/) }, DOUBLE, CHARACTER]
    }
};
