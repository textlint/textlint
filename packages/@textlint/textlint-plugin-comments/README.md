# @textlint/textlint-plugin-comments

[textlint](https://github.com/textlint/textlint) plugin that lints comments in source code.

It finds the comments of a file, and gives their prose to rules.
The rules that you use for Markdown work for comments without changes.

```ts
// This comment is checked
const text = "This text is not checked";
```

- Supports more than 70 languages without configuration, and other languages by [configuration](#languages)
- Reads JSDoc, Javadoc, Doxygen, docstrings, and XML documentation comments. Only their descriptions are checked
- `--fix` changes only the prose of comments. It never changes the code

## Install

    npm install --save-dev @textlint/textlint-plugin-comments

It requires textlint v16 or later.

## Usage

Add the plugin to `.textlintrc.json`.

```json
{
    "plugins": {
        "@textlint/comments": true
    },
    "rules": {
        "no-todo": true
    }
}
```

    textlint "src/**/*.ts"

### Use another configuration for source code

Comments are written differently from documents.
Many comments are a phrase and not a sentence, so rules that require a period or a capital letter report most comments.
We recommend a separate configuration file for source code, without these rules.

```json5
// .textlintrc.code.json
{
    "plugins": {
        "@textlint/comments": true
    },
    "filters": {
        "comments": true
    },
    "rules": {
        "preset-ja-technical-writing": {
            // `// ユーザーを取得` has no period
            "ja-no-mixed-period": false,
            // `foo!` and `foo?` can be names in code
            "no-exclamation-question-mark": false
        }
    }
}
```

    textlint README.md docs/
    textlint --config .textlintrc.code.json "src/**/*.ts"

- Off: rules about the end and the start of a sentence, such as `ja-no-mixed-period`, `en-capitalization`, and `period-in-list-item`
- Off or adjusted to your style: rules about spaces, such as `ja-space-between-half-and-full-width`. They work, but they report many lines in existing code
- On: rules about words and expressions, such as `terminology`, `prh`, `common-misspellings`, `no-doubled-joshi`, and `no-todo`

### Ignore comments

[textlint-filter-rule-comments](https://github.com/textlint/textlint-filter-rule-comments) works in the comments of every language.

```ts
// textlint-disable
// This comment is not checked
// textlint-enable
```

## What is checked

Comments are read as Markdown after the markers, such as `//` and ` * `, are removed.
Line comments on consecutive lines are one document, so a sentence can continue on the next line.

These parts are not checked.

- Code and string literals
- Types and names of documentation tags, such as `{string} name` in `@param {string} name - description`
- Examples: `@example`, `<code>`, code blocks of Markdown, and examples of a REPL such as `>>> f(1)`
- Directives for tools, such as `eslint-disable`, `@ts-expect-error`, `noqa`, and `//go:generate`
- License notices
- Commented-out code. It is found by the look of each line, so some lines of code are checked as prose
- Lines that have only symbols, and shebang

`--fix` skips a fix that would end the comment, or that would add or remove a line. The error is still reported.

## Options

```json5
{
    "plugins": {
        "@textlint/comments": {
            "extensions": {
                // Use a language for the extension or the file name
                ".inc": "php",
                "Justfile": "shell",
                // Do not check the files
                ".json": false
            },
            "languages": {
                // Add a language
                "my-language": {
                    "extensions": [".my"],
                    "lineComments": ["#"],
                    "blockComments": [{ "start": "/*", "end": "*/" }],
                    "strings": [{ "start": "\"", "end": "\"" }]
                }
            }
        }
    }
}
```

### `extensions`

- `Record<string, string | false>`

The language of each extension or file name. The name is one of [Supported languages](#supported-languages), or a name in `languages`.
`false` excludes the files.

### `languages`

- `Record<string, LanguageDefinition>`

Definitions of languages. A definition replaces the built-in definition of the same name.
For an extension that a built-in language has too, your definition is used.

| Property | Description |
| --- | --- |
| `extensions` | Extensions, such as `.ts`, and file names, such as `Dockerfile` |
| `lineComments` | Starts of a comment that continues until the end of the line |
| `blockComments` | `start` and `end` of a comment. `nested: true` if comments can be in a comment |
| `strings` | `start` and `end` of a literal. Comment markers in it are ignored |
| `strings[].escape` | The character that escapes `end`. Default: `\`. `false` if nothing escapes it |
| `strings[].multiline` | `true` if the literal can have line endings. Default: `false` |
| `strings[].interpolation` | `[start, end]` of code in the literal, such as `["${", "}"]` |
| `embedded` | `start`, `end`, and `language` of a part in another language, such as `<script>` |
| `detect` | A regular expression that finds this language when languages share an extension |

`start` is a text, or `{ "pattern": "regular expression" }`.
For example, a comment that starts only at the start of a line is `{ "pattern": "^#" }`.

The built-in definitions in [languages.ts](./src/languages.ts) have the same format.

## Supported languages

Document formats, such as Markdown, HTML, and LaTeX, are not in the list. Use the plugins for them.

| Language | Extensions and file names |
| --- | --- |
| `abap` | `.abap` |
| `ada` | `.ada`, `.adb`, `.ads` |
| `assembly` | `.s`, `.S` |
| `nasm` | `.asm`, `.nasm` |
| `awk` | `.awk` |
| `batch` | `.bat`, `.cmd` |
| `c` | `.c`, `.h` |
| `clojure` | `.clj`, `.cljs`, `.cljc`, `.edn` |
| `cmake` | `.cmake` |
| `cobol` | `.cob`, `.cbl`, `.cpy`, `.cobol` |
| `coffeescript` | `.coffee`, `.cson` |
| `cpp` | `.cc`, `.cpp`, `.cxx`, `.c++`, `.hh`, `.hpp`, `.hxx`, `.h++`, `.inl`, `.ipp`, `.ino`, `.cu`, `.cuh`, `.metal`, `.glsl`, `.vert`, `.frag`, `.comp`, `.hlsl`, `.fx`, `.cl` |
| `crystal` | `.cr` |
| `csharp` | `.cs`, `.csx` |
| `css` | `.css` |
| `d` | `.d`, `.di` |
| `dart` | `.dart` |
| `dockerfile` | `Dockerfile`, `Containerfile`, `.dockerfile` |
| `elixir` | `.ex`, `.exs` |
| `elm` | `.elm` |
| `erlang` | `.erl`, `.hrl` |
| `fortran` | `.f90`, `.f95`, `.f03`, `.f08` |
| `fortran-fixed` | `.f`, `.for`, `.f77`, `.ftn` |
| `foxpro` | `.prg` |
| `fsharp` | `.fs`, `.fsi`, `.fsx` |
| `gdscript` | `.gd` |
| `go` | `.go` |
| `graphql` | `.graphql`, `.gql` |
| `groovy` | `.groovy`, `.gradle`, `.gvy`, `Jenkinsfile` |
| `haskell` | `.hs`, `.hsc` |
| `hcl` | `.tf`, `.tfvars`, `.hcl`, `.nomad` |
| `ini` | `.ini`, `.cfg`, `.conf`, `.properties`, `.editorconfig`, `.env`, `.gitignore`, `.gitattributes`, `.dockerignore` |
| `java` | `.java` |
| `javascript` | `.js`, `.mjs`, `.cjs`, `.jsx` |
| `json` | `.json`, `.jsonc`, `.json5` |
| `jsonnet` | `.jsonnet`, `.libsonnet` |
| `julia` | `.jl` |
| `kotlin` | `.kt`, `.kts` |
| `less` | `.less` |
| `lisp` | `.lisp`, `.lsp`, `.cl`, `.asd`, `.el`, `.scm`, `.ss`, `.sld`, `.rkt` |
| `lua` | `.lua`, `.luau`, `.rockspec` |
| `make` | `.mk`, `.mak`, `Makefile`, `makefile`, `GNUmakefile` |
| `matlab` | `.m` |
| `nim` | `.nim`, `.nims`, `.nimble` |
| `nix` | `.nix` |
| `objective-c` | `.mm`, `.m` |
| `ocaml` | `.ml`, `.mli`, `.mll`, `.mly`, `.sml`, `.sig` |
| `pascal` | `.pas`, `.pp`, `.dpr`, `.dpk`, `.lpr` |
| `perl` | `.pl`, `.pm`, `.t`, `.psgi` |
| `php` | `.php`, `.phtml`, `.ctp` |
| `powershell` | `.ps1`, `.psm1`, `.psd1` |
| `prolog` | `.prolog`, `.plt`, `.pl` |
| `protobuf` | `.proto` |
| `purescript` | `.purs` |
| `python` | `.py`, `.pyi`, `.pyw`, `.bzl`, `.star`, `BUILD`, `WORKSPACE`, `.bazel`, `SConstruct`, `Snakefile` |
| `r` | `.r`, `.R` |
| `ruby` | `.rb`, `.rake`, `.gemspec`, `.ru`, `.podspec`, `Gemfile`, `Rakefile`, `Podfile`, `Vagrantfile`, `Brewfile`, `Fastfile` |
| `rust` | `.rs` |
| `sas` | `.sas` |
| `scala` | `.scala`, `.sbt`, `.sc` |
| `scss` | `.scss`, `.sass` |
| `shell` | `.sh`, `.bash`, `.zsh`, `.ksh`, `.fish`, `.bats`, `.bashrc`, `.zshrc`, `.bash_profile`, `.profile` |
| `solidity` | `.sol` |
| `sql` | `.sql`, `.pls`, `.pks`, `.pkb`, `.plsql`, `.tsql`, `.psql`, `.ddl` |
| `svelte` | `.svelte` |
| `swift` | `.swift` |
| `tcl` | `.tcl`, `.tk` |
| `toml` | `.toml` |
| `typescript` | `.ts`, `.mts`, `.cts`, `.tsx` |
| `verilog` | `.v`, `.vh`, `.sv`, `.svh` |
| `vhdl` | `.vhd`, `.vhdl` |
| `vim` | `.vim`, `.vimrc` |
| `visual-basic` | `.vb`, `.vbs`, `.bas`, `.frm` |
| `vue` | `.vue` |
| `wolfram` | `.wl`, `.wls` |
| `xml` | `.xml`, `.xsl`, `.xslt`, `.xsd`, `.svg`, `.plist`, `.csproj`, `.vbproj`, `.fsproj`, `.props`, `.targets`, `.resx` |
| `xojo` | `.xojo_code`, `.xojo_window` |
| `yaml` | `.yml`, `.yaml` |
| `zig` | `.zig`, `.zon` |

## Limitations

- The plugin does not parse the code. An unusual literal can hide a comment, or look like one. Please [create an issue](https://github.com/textlint/textlint/issues) with the code
- Text in JSX, such as `<p>text</p>`, is not checked, because it is not a comment. A quote or `//` in the text can be misread as a string or a comment
- textlint has one configuration for all files of a run, so documents and code with different rules need [two configurations](#use-another-configuration-for-source-code). Editor integrations that load one configuration for a workspace, such as vscode-textlint, use only one of them
- A file name that starts with a dot, such as `.bashrc`, is found by its path but not in a directory

## Changelog

See [Releases page](https://github.com/textlint/textlint/releases).

## Running tests

Install devDependencies and Run `pnpm test`:

    pnpm install && pnpm test

## Contributing

Pull requests and stars are always welcome.

For bugs and feature requests, [please create an issue](https://github.com/textlint/textlint/issues).

## License

MIT © azu
