# Migration Guide to textlint v17

textlint v17 searches files with [`@secretlint/walker`](https://www.npmjs.com/package/@secretlint/walker) instead of [node-glob](https://github.com/isaacs/node-glob).
`.textlintignore` now has the format of `.gitignore`, textlint reads `.textlintignore` files in subdirectories too, and textlint reads `.gitignore` files by default.

## Requirements

- Node.js `>=22.18.0` (`@secretlint/walker` requires it)

## `.textlintignore` has the format of `.gitignore`

A line of `.textlintignore` was a glob pattern of node-glob that was matched with the path from the current directory.
It is now a rule of [`.gitignore`](https://git-scm.com/docs/gitignore#_pattern_format).

| `.textlintignore` line | Before (v16) | After (v17) |
| --- | --- | --- |
| `ignored.md` | `ignored.md` in the current directory | `ignored.md` in any directory |
| `/ignored.md` | No file (it was read as an absolute path) | `ignored.md` in the directory of the `.textlintignore` |
| `*.md` | Markdown files in the current directory | Markdown files in any directory |
| `docs` or `docs/` | No file | The directory `docs` at any depth and all files in it |
| `docs/**` | Files in `docs/` | Files in `docs/` (the same) |
| `!keep.md` | No meaning | Includes `keep.md` again when a rule above ignores it |
| `{a,b}.md` | `a.md` and `b.md` | The name `{a,b}.md`. `.gitignore` has no braces: write `a.md` and `b.md` on two lines |

To keep a rule only for the root directory, start it with `/`, such as `/ignored.md` or `/*.md`.

## `.textlintignore` files in subdirectories

textlint reads the `.textlintignore` files in the current directory and in its subdirectories, like `.gitignore`.
The rules of a file apply to its directory and below, and the rules of a deeper file are stronger.
textlint does not read `.textlintignore` files above the current directory.

## textlint reads `.gitignore`

textlint reads the `.gitignore` files in the current directory and in its subdirectories, and it does not lint the files that they ignore, such as `dist/` or `node_modules/`.
This is also true when you give the path of such a file, and with `--ignore-path`.
`.gitignore` and `.textlintignore` decide each by itself, so `!` in `.textlintignore` does not include again a file that `.gitignore` ignores.

To lint files that `.gitignore` ignores, such as generated documents, use `--no-gitignore`:

```sh
textlint --no-gitignore "dist/**/*.md"
```

## `--no-ignore`

A file that an ignore file ignores is not linted even if you give its path, and this is not an error.
`--no-ignore` reads no ignore file (`.gitignore`, `.textlintignore`, and the file of `--ignore-path`), so you can lint such a file:

```sh
textlint --no-ignore docs/draft.md
```

## `--ignore-path` replaces `.textlintignore`

`--ignore-path` has no default value.
Without it, textlint reads the `.textlintignore` files.
With it, textlint reads only the given file, and its rules are matched from the current directory.

## `createLinter()`: `ignoreFileNames` option

`createLinter()` reads no ignore file by default, as before.
To read the `.gitignore` and `.textlintignore` files in `cwd` and its subdirectories as the CLI does, pass `ignoreFileNames`:

```js
import { createLinter, loadTextlintrc } from "textlint";
const linter = createLinter({
    descriptor: await loadTextlintrc(),
    ignoreFileNames: [".gitignore", ".textlintignore"]
});
const result = await linter.scanFilePath("README.md"); // "ok" or "ignored" or "error"
```

`ignoreFilePath` still reads one ignore file, and its lines now have the format of `.gitignore`.

## Glob patterns in arguments

The glob patterns that you give to textlint use the syntax of [`path.matchesGlob()`](https://nodejs.org/api/path.html#pathmatchesglobpath-pattern) of Node.js, and `*` and `**` match dot files as before.
Most patterns select the same files. These are the differences from node-glob:

- **Case of letters:** Letters are matched with their case on every platform. node-glob ignored the case on macOS and Windows.
- **`\`:** `\` is a path separator, not an escape character. To select a file whose name has a glob character, pass its path: a path of an existing file or directory is read as a path, even when it has `[`, `(`, or `{`, such as `app/[id]/page.md`.
- **Symbolic links:** textlint does not follow symbolic links and does not lint them, both when it finds them in a directory and when you give their paths. node-glob followed a link to a directory in some patterns and returned links to files.
- **Order:** The order of the linted files, and of the results, can differ.

## `.git` and `node_modules`

textlint never searches `.git` and `node_modules` directories, as before.
A pattern that selects files only in them, such as `node_modules/**/*.md`, is now "not found target files" (exit status 2) instead of linting no file.
