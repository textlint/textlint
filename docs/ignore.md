---
id: ignore
title: Ignoring Text
---

Use `.textlintignore` to ignore certain files and folders completely.
textlint also does not lint files that `.gitignore` ignores.

Use [textlint-filter-rule-comments](https://github.com/textlint/textlint-filter-rule-comments) to ignore parts of files.

### Which files textlint ignores

| Source | Read by default | How to stop reading it |
| --- | --- | --- |
| `.textlintignore` files in the current directory and its subdirectories | Yes | `--ignore-path <file>` reads that file instead, `--no-ignore` |
| `.gitignore` files in the current directory and its subdirectories | Yes | `--no-gitignore`, `--no-ignore` |
| `.git` and `node_modules` directories | Always ignored | - |

A file is ignored if any of these ignores it.
An ignored file is not linted even if you give its path to textlint, and this is not an error.
To lint it anyway, use [`--no-ignore`](#linting-an-ignored-file).

### Ignoring Files: .textlintignore

To exclude files from linting, create a `.textlintignore` file in the root of your project.

Example:

```
# Ignore a file in the root directory:
/ignored.md

# Ignore a directory and the files in it:
vendor/

# Ignore files at any depth:
*.draft.md

# Do not ignore a file that a rule above ignores:
!important.draft.md
```

A `.textlintignore` file has the same format as a [`.gitignore` file of Git](https://git-scm.com/docs/gitignore#_pattern_format).
For example, `docs` ignores every file or directory named `docs` and the files in it, and `*.md` ignores Markdown files in every directory.
A line with `/` at the start or in the middle, such as `/ignored.md` or `docs/draft.md`, is matched from the directory of the `.textlintignore` file.

textlint reads the `.textlintignore` files in the current directory and in its subdirectories.
The rules of a `.textlintignore` file apply to its directory and below, and the rules of a deeper file are stronger.

Example: the project has these two ignore files.

`.textlintignore`:

```
*.draft.md
```

`docs/.textlintignore`:

```
!keep.draft.md
/api/
```

`textlint "**/*.md"` gives these results:

| File | Result |
| --- | --- |
| `README.md` | Linted |
| `docs/a.draft.md` | Ignored by `*.draft.md` in `.textlintignore` |
| `docs/keep.draft.md` | Linted: `!keep.draft.md` in `docs/.textlintignore` includes it again |
| `docs/api/index.md` | Ignored by `/api/` in `docs/.textlintignore` (matched from `docs/`) |

textlint does not read `.textlintignore` files in the directories above the current directory.

#### `--ignore-path`

You can also specify path to a file containing patterns that describes files to ignore by `--ignore-path` flag.
When `--ignore-path` is given, textlint reads only this file instead of the `.textlintignore` files.
Its rules are matched from the current directory.

Example: `.textlintignore.dev` has these lines.

```
# Skip drafts and archived docs
*.draft.md
/docs/archive/
```

```sh
textlint --ignore-path .textlintignore.dev "docs/**/*.md"
```

This lints `docs/**/*.md` without `*.draft.md` files and without the files in `docs/archive/`.
The `.textlintignore` files are not read in this run.

### Ignoring Files: .gitignore

textlint reads the `.gitignore` files in the current directory and in its subdirectories, and it does not lint the files that they ignore.
It does not read `.gitignore` files above the current directory, `.git/info/exclude`, or the global ignore file of Git.

`.gitignore` and `.textlintignore` decide each by itself: a file is ignored if either of them ignores it.
A `!` line in `.textlintignore` does not include again a file that `.gitignore` ignores.
To lint files that `.gitignore` ignores, such as generated documents, use `--no-gitignore`.

```sh
textlint --no-gitignore "dist/**/*.md"
```

`--ignore-path` does not change this: textlint reads `.gitignore` files with `--ignore-path` too.

### Linting an ignored file

A file that `.textlintignore`, `.gitignore`, or the file of `--ignore-path` ignores is not linted even if you give its path to textlint:

```sh
# docs/draft.md is in .textlintignore: textlint lints nothing and exits with status 0
textlint docs/draft.md
```

To lint it anyway, use `--no-ignore`. textlint then reads no ignore file:

```sh
textlint --no-ignore docs/draft.md
```

textlint never searches `.git` and `node_modules` directories, also with `--no-ignore`.

### Ignoring parts of files

[textlint-filter-rule-comments](https://github.com/textlint/textlint-filter-rule-comments) provide filtering function by using comments.

```
<!-- textlint-disable -->

Disables all rules between comments

<!-- textlint-enable -->
```

Allow to short `textlint-filter-rule-comments` to `comments`.

Add filter rule name to `filters` field.

```json
{
  "filters": {
    "comments": true
  }
}
```
