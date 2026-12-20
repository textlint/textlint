# File search

[日本語](requirements.ja.md)

## About this document

File search turns the file paths, directory paths, and glob patterns that a user gives to textlint into the list of files to lint, and leaves out the files that the user ignores.
The CLI (`textlint`), the MCP server, and `createLinter()` (`lintFiles()`, `fixFiles()`, and `scanFilePath()`) use it.
The parent Product is [textlint](../../product.md).

### Scope

- What a file path, a directory path, and a glob pattern select
- Ignore files: `.textlintignore`, `.gitignore`, and the file of `--ignore-path`
- The directories that are never searched
- Dot files and symbolic links
- What happens when no file is found

### Out of scope

- Which files a plugin can process (the extensions). The plugins decide it, and file search only uses the extensions to expand a directory.
- Ignoring parts of a file. Filter rules such as `textlint-filter-rule-comments` do it.
- `lintText()` and `fixText()`, which take text and do not search files.
- `.git/info/exclude` and the global ignore file of Git. textlint does not read them.

## User stories

### Lint the files of a project with one command

As a textlint user, I want to give directories and glob patterns so that textlint lints the files of the project that a plugin can process.

**Acceptance criteria:**

Scenario: When a directory is given, textlint lints the files in it with the extensions of the plugins

- Given: `docs/` has `a.md`, `sub/b.md`, `.github/c.md`, and `image.png`, and the Markdown plugin is enabled
- When: The user runs `textlint docs`
- Then: textlint lints `a.md`, `sub/b.md`, and `.github/c.md`, and it does not lint `image.png`

Scenario: When a glob pattern is given, textlint lints the files that match it, including dot files

- Given: The project has `README.md` and `.github/PULL_REQUEST_TEMPLATE.md`
- When: The user runs `textlint "**/*.md"`
- Then: textlint lints both files

Scenario: textlint never searches `.git` and `node_modules`

- Given: The project has `node_modules/pkg/README.md` and `docs/a.md`
- When: The user runs `textlint "**/*.md"`
- Then: textlint lints `docs/a.md` only

Scenario: When nothing matches, textlint reports an error

- Given: The project has no `.txt` file
- When: The user runs `textlint "**/*.txt"`
- Then: textlint exits with status 2 and says that no target file is found

### Ignore files with the format that I already know

As a textlint user, I want to write `.textlintignore` like `.gitignore` so that I can ignore files without learning another format.

**Acceptance criteria:**

Scenario: A line of `.textlintignore` has the meaning of `.gitignore`

- Given: `.textlintignore` has `docs`, `*.draft.md`, and `!keep.draft.md`, and the project has `docs/a.md`, `sub/docs/b.md`, `sub/x.draft.md`, `sub/keep.draft.md`, and `c.md`
- When: The user runs `textlint "**/*.md"`
- Then: textlint lints `sub/keep.draft.md` and `c.md` only

Scenario: A `.textlintignore` in a subdirectory ignores files in that directory

- Given: `sub/.textlintignore` has `b.md`, and the project has `sub/b.md` and `other/b.md`
- When: The user runs `textlint .` in the root directory
- Then: textlint lints `other/b.md` and does not lint `sub/b.md`

Scenario: A file that is ignored is not linted even if its path is given

- Given: `.textlintignore` has `ignored.md`
- When: The user runs `textlint ignored.md`
- Then: textlint lints no file and exits with status 0

Scenario: When `--ignore-path` is given, textlint reads that file instead of `.textlintignore`

- Given: `custom-ignore` has `a.md`, and `sub/.textlintignore` has `b.md`
- When: The user runs `textlint --ignore-path custom-ignore .`
- Then: textlint does not lint `a.md`, and it lints `sub/b.md`

Scenario: When the file of `--ignore-path` does not exist, textlint ignores nothing

- Given: `missing-ignore` does not exist
- When: The user runs `textlint --ignore-path missing-ignore .`
- Then: textlint lints the files as if no ignore file were given

Scenario: `--no-ignore` lints a file that an ignore file ignores

- Given: `.textlintignore` has `ignored.md`, and `.gitignore` has `dist/`
- When: The user runs `textlint --no-ignore ignored.md dist/a.md`
- Then: textlint lints both files

### Leave out the files that Git ignores

As a textlint user, I want textlint to leave out the files that `.gitignore` ignores, such as generated documents, so that I do not repeat them in `.textlintignore`.

**Acceptance criteria:**

Scenario: textlint does not lint files that `.gitignore` ignores

- Given: `.gitignore` has `dist/`, and the project has `dist/a.md` and `docs/b.md`
- When: The user runs `textlint "**/*.md"`
- Then: textlint lints `docs/b.md` only

Scenario: `--no-gitignore` lints files that `.gitignore` ignores

- Given: `.gitignore` has `dist/`, and the project has `dist/a.md`
- When: The user runs `textlint --no-gitignore "dist/**/*.md"`
- Then: textlint lints `dist/a.md`

Scenario: `.textlintignore` does not include again a file that `.gitignore` ignores

- Given: `.gitignore` has `dist/`, and `.textlintignore` has `!dist/a.md`
- When: The user runs `textlint "**/*.md"`
- Then: textlint does not lint `dist/a.md`

Scenario: `.gitignore` is read with `--ignore-path` too

- Given: `.gitignore` has `dist/`, and `custom-ignore` exists
- When: The user runs `textlint --ignore-path custom-ignore "**/*.md"`
- Then: textlint does not lint the files in `dist/`

### Check whether a file is ignored from a program

As the author of an editor integration, I want to know whether a file is ignored so that I lint the text of an open file only when the CLI would lint it.

**Acceptance criteria:**

Scenario: `scanFilePath()` tells whether a file is ignored

- Given: `createLinter({ descriptor, ignoreFileNames: [".textlintignore"] })`, and `sub/.textlintignore` has `b.md`
- When: The program calls `linter.scanFilePath("sub/b.md")`
- Then: The status is `ignored`

Scenario: `createLinter()` reads no ignore file by default

- Given: `createLinter({ descriptor })`, and `.textlintignore` has `a.md`
- When: The program calls `linter.scanFilePath("a.md")`
- Then: The status is `ok`

## KPIs

### Search time

- **Current value:** Unmeasured for the walker. glob 13 took 173 ms for `**/*.md` in 20,000 Markdown files and 10,000 files in `node_modules` (measured in #2252).
- **Target value:** Not slower than glob 13 on the same files
- **Measurement method:** The `search-files` phase of `textlint --profile`, and `pnpm run compare`
- **Measurement period:** When file search changes

## Functional requirements

### Select files

**Overview:** textlint turns each argument into the files that it selects, and joins the results.

**Input:** File paths, directory paths, and glob patterns, the current directory, and the extensions of the plugins

**Output:** The absolute paths of the files, in the form of the platform

#### Applicable conditions

##### Paths

A path of an existing file selects the file.
A path of an existing directory selects the files in it and its subdirectories that have one of the extensions of the plugins.
A path is read as a path even when its name has glob characters such as `(`, `[`, or `{`.
A path outside the current directory can be given, and ignore files do not apply to it.

##### Glob patterns

An argument that is not an existing path is a glob pattern from the current directory.
The syntax is the one of `path.matchesGlob()` of Node.js, and `*`, `**`, and `?` match names that start with `.`.
Letters are matched with their case on every platform.
`\` is a path separator, not an escape character.

##### Directories that are never searched

`.git` and `node_modules` directories at any depth are never searched, and files in them are never selected.

##### Symbolic links

A symbolic link is not followed and is not selected, both when it is found in a directory and when its path is given.

#### Exceptional behavior

##### No file is found

When no argument selects a file, and no file is left out only by ignore files or because it is a symbolic link, textlint reports that no target file is found (exit status 2 in the CLI).

##### All files are ignored

When the arguments select files and all of them are ignored or are symbolic links, textlint lints no file, and this is not an error.

### Ignore files

**Overview:** textlint leaves out the files that ignore rules ignore.

**Input:** `.gitignore` files, and `.textlintignore` files or the file of `--ignore-path` (`ignoreFilePath`)

**Output:** The selected files without the ignored files

#### Applicable conditions

##### Format

An ignore file has the format of `.gitignore` of Git: comments, blank lines, `!` to include a file again, a trailing `/` for directories, `*`, `?`, `[...]`, `**`, and `\` escapes.
A line with `/` at the start or in the middle is matched from the directory of the file.
A file in an ignored directory is ignored, and `!` cannot include it again.

##### `.textlintignore` files

Without `--ignore-path`, the CLI and the MCP server read the `.textlintignore` files in the current directory and in its subdirectories.
The rules of a file apply to its directory and below, and the rules of a deeper file are stronger.
`.textlintignore` files above the current directory are not read.
`createLinter()` reads them when `ignoreFileNames` has `.textlintignore`, and reads no ignore file by default.

##### `--ignore-path`

With `--ignore-path`, textlint reads only that file instead of the `.textlintignore` files, and its rules are matched from the current directory.

##### `.gitignore` files

Unless `--no-gitignore` is given, the CLI and the MCP server read the `.gitignore` files in the current directory and in its subdirectories, also with `--ignore-path`.
They are read in the same way as `.textlintignore` files, and `.gitignore` files above the current directory are not read.
`.gitignore` and the other ignore files decide each by itself: a file is ignored if any of them ignores it, and `!` in one of them does not include again a file that another ignores.
`createLinter()` reads them when `ignoreFileNames` has `.gitignore`.

##### `--no-ignore`

With `--no-ignore`, the CLI and the MCP server read no ignore file: `.gitignore`, `.textlintignore`, and the file of `--ignore-path`. `.git` and `node_modules` are still not searched.

#### Exceptional behavior

##### The file of `--ignore-path` does not exist

textlint ignores nothing and lints the files.

##### The file of `--ignore-path` cannot be read

textlint stops with an error that names the file.

## Data requirements

### Required data

- **Arguments:** The file paths, directory paths, and glob patterns that the user gives
- **Ignore rules:** The lines of the ignore files. textlint reads them for one run and keeps nothing.

### Relationships

The extensions of the plugins decide the files that a directory path selects.

### Personal information

None. File search reads names of files and directories, and the lines of ignore files.

## External service dependencies

None. File search reads the local file system only.

## Security considerations

File search must not read files outside what the arguments select: it does not follow symbolic links, so a link cannot make textlint read a directory outside the project.
A glob pattern given by a user must not make a search take time that grows exponentially with the length of a path.

## Open questions

None.
