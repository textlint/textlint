# File search design

[日本語](design.ja.md)

## About this document

This document designs [File search](requirements.md) of [textlint](../../product.md): how textlint turns arguments into patterns, how it walks the file system with `@secretlint/walker`, and how it tells "all files are ignored" from "no file is found".

### Audience

People and agents who change how textlint finds files or reads ignore files.

### Prerequisites

- [The README of `@secretlint/walker`](https://github.com/secretlint/secretlint/tree/main/packages/@secretlint/walker): the glob syntax of `patterns`, the `.gitignore` meaning of `ignoreRules` and `ignoreFileNames`, and the options for dot files and symbolic links
- `createLinter()` in `packages/textlint/src/createLinter.ts`, which calls file search from `lintFiles()`, `fixFiles()`, and `scanFilePath()`

### Outside this document

- How the extensions of the plugins are collected. The descriptor of the configuration has them (`availableExtensions`).

## Implementation approach

File search is `packages/textlint/src/util/find-util.ts`. It has three steps.

1. `pathsToGlobPatterns()` turns each argument that is an existing directory into `dir/**/*.{ext,...}` with the extensions of the plugins (`path-to-glob-pattern`). Other arguments are kept.
2. `searchFiles()` calls `walk()` of `@secretlint/walker` with the patterns and the ignore rules, and returns the found files.
3. When the walk finds no file, `searchFiles()` walks again without the ignore files to tell "all files are ignored" from "no file is found".

After file search, `separateByAvailability()` leaves out files whose extension no plugin processes, because a glob pattern such as `src/*` can select them.

The walker is used with these options:

| Option | Value | Reason |
| --- | --- | --- |
| `patterns` | The output of step 1 | The walker reads an existing path as a path, and other entries as glob patterns |
| `dot` | `true` | textlint has always selected dot files such as `.github/*.md` |
| `followSymlinks` | `false` | A link must not make textlint read outside the project, and a link to a parent directory must not list the tree again |
| `ignoreRules` | `[["**/.git", "**/node_modules"], <lines of ignoreFilePath>]` | `.git` and `node_modules` are pruned: the walker does not read them. The file of `ignoreFilePath` is matched from `cwd` |
| `ignoreFileNames` | `ignoreFileNames` of the options | The CLI passes `.gitignore` unless `--no-gitignore` is given, and `.textlintignore` unless `--ignore-path` is given. The walker decides each name by itself, so `!` in `.textlintignore` does not include again what `.gitignore` ignores |
| `ignoreCase` | `false` (default) | The same as Git on a case-sensitive file system |

The walker returns absolute paths with `/`. On Windows, `searchFiles()` converts them with `path.normalize()`, so the results have the form of the platform as before.

`@secretlint/walker` is an ES module, and `textlint` is built as CommonJS. `searchFiles()` loads it with `import()` once and keeps the module.

## Architecture and sequence diagrams

```mermaid
sequenceDiagram
    participant CLI as cli.ts
    participant Linter as createLinter
    participant Find as find-util
    participant Walker as @secretlint/walker
    CLI->>Linter: ignoreFileNames [".gitignore", ".textlintignore"], or ignoreFilePath (--ignore-path) with [".gitignore"]
    Linter->>Find: pathsToGlobPatterns(args, extensions)
    Linter->>Find: searchFiles(patterns, { cwd, ignoreFilePath, ignoreFileNames })
    Find->>Find: read the file of ignoreFilePath
    Find->>Walker: walk({ patterns, ignoreRules, ignoreFileNames, dot, followSymlinks: false })
    Walker-->>Find: files
    alt no file
        Find->>Walker: walk({ patterns, ignoreRules: [.git, node_modules], listSymlinks: true })
        Walker-->>Find: files without ignore files
    end
    Find-->>Linter: { ok, items } or SearchFilesNoTargetFileError
```

## Data model and ER diagrams

`SearchFilesOptions`:

| Field | Type | Meaning |
| --- | --- | --- |
| `cwd` | `string` | The directory that relative paths, glob patterns, and the rules of `ignoreFilePath` are matched from |
| `ignoreFilePath` | `string \| undefined` | The path of one ignore file |
| `ignoreFileNames` | `string[] \| undefined` | The names of the ignore files read in `cwd` and its subdirectories |

`SearchFilesResult` is `{ ok: true, items: string[] }` or `{ ok: false, errors: [{ type: "SearchFilesNoTargetFileError" }] }`.
`scanFilePath()` maps it to `ok`, `ignored`, or `error`.

No relationship diagram is needed: the data is a list of paths and a list of rules.

## APIs and interfaces

### CLI

- No option: `{ ignoreFileNames: [".gitignore", ".textlintignore"] }`
- `--ignore-path <file>`: `{ ignoreFilePath: <file>, ignoreFileNames: [".gitignore"] }`. The option has no default value.
- `--no-gitignore`: `.gitignore` is left out of `ignoreFileNames`.
- `--no-ignore`: `{ ignoreFileNames: [] }`, and `--ignore-path` is not read. Only the default rules for `.git` and `node_modules` stay.

The MCP server receives the same options from the CLI.

### `createLinter()`

`CreateLinterOptions` has `ignoreFilePath` and `ignoreFileNames`. Both are optional, and when both are given the walker uses both: a file is ignored if either ignores it.
The default reads no ignore file, so a program decides which ignore files apply.

### Failures

- A pattern over a limit of the walker (for example, braces that expand to more than 1024 patterns) throws `GlobPatternError` of the walker, and the run stops with that error.
- The file of `ignoreFilePath` that does not exist gives no rule. Another read error throws `Failed to read ignore file: <path>` with the cause.

## External service integration

None. `@secretlint/walker` is a library that reads the local file system; it was chosen because it has the `dot` option and the `.gitignore` meaning that textlint needs, and it has no dependency.

## Data handling

File search reads names of files and directories and the lines of ignore files for one run, and keeps nothing.

## Authentication and authorization notes

None. File search reads only what the user running textlint can read.

## Security considerations

- `followSymlinks: false` keeps the walk inside the directories of the arguments.
- The walker matches glob patterns and ignore rules without regular expressions, so the time is in proportion to the length of a path, and patterns over its limits are errors instead of long runs.

## Deployment notes

This is a breaking change of a major version: the meaning of `.textlintignore` lines changes, `.textlintignore` files in subdirectories are read, `--ignore-path` replaces them, `.gitignore` files are read by default (`--no-gitignore` to stop), and `engines.node` becomes `>=22.18.0` (required by `@secretlint/walker`). The migration guide describes the changes.

## Alternatives considered

### `fs.globSync()` of Node.js (#2254)

It has no dependency, but it has no `dot` option. Emulating `dot: true` by rewriting patterns made the search slower (`**/*.md` in the textlint repository: 16–26 ms with glob, 64–79 ms), and Node.js finds dot files under `**` only since `^22.22.1 || >=24.13.1`.

### The walker with minimatch, keeping the meaning of node-glob (#2252)

It keeps the meaning of `.textlintignore` lines (glob patterns from `cwd`) and the syntax of glob, but it adds `minimatch` and code that matches ignore patterns in the way of node-glob.
textlint changes in a major version anyway, so `.textlintignore` takes the meaning of `.gitignore`, which users know, and the walker's own matcher is used.

### Not reading `.gitignore` by default

ESLint, Biome, and markdownlint-cli2 read `.gitignore` only when a user enables it, and Prettier, oxlint, and Ruff read it by default.
textlint changes in a major version anyway, and secretlint, which shares the walker, reads `.gitignore` by default with `--no-gitignore`.
Reading it leaves out generated documents such as `dist/` without a `.textlintignore`, so textlint reads it, and `--no-gitignore` serves the users who lint ignored files.

### Keeping node-glob

glob gets vulnerability reports through its dependencies (#2251), and its `ignore` option gives `.textlintignore` a meaning that differs from `.gitignore` (`docs/sub` does not ignore the files in it).

## Open questions

Two gaps come from `@secretlint/walker` 15.0.0 and are left to a fix in the walker:

- A glob that starts outside `cwd` (`../shared/**/*.md`) applies the `.textlintignore` files found under its directory, although Requirements say that ignore files do not apply outside `cwd`. A file path outside `cwd` is not affected.
- An absolute glob whose first segment has glob characters (`/*.md`) is walked from `cwd` instead of from `/`.
