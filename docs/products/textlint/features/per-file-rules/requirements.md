# Per-file configuration

[日本語](requirements.ja.md)

## About this document

This feature lets one configuration file use different rules, plugin options, and filter rules for different files.
A project often keeps several kinds of text together, such as documents and the comments in source code, or articles and books.
Each kind follows its own writing guidelines, so one set of rules reports too much on one of them or too little on the other.
Files that one plugin reads can also need different options, such as HTML files and templates with their own tags.
The parent Product is [textlint](../../product.md).

The configuration is either one object for every file, or a list of such objects, each with the files it is for.
textlint chooses one entry of the list for each file and never merges two entries.
A reader of the configuration can then see everything that applies to a file in one place.

### Scope

- Writing a list of configurations, each for files that match patterns, in every configuration format that textlint reads
- Choosing the entry for a file, in the CLI, editors, the MCP server, and the Node.js API
- Showing the configuration that applies to a file

### Out of scope

- Merging entries, inheriting from another configuration, and reading a configuration file in each directory
- Choosing which files textlint checks. The arguments of the command, `.textlintignore`, and plugins decide this
- Configuration files written in TypeScript. The feature needs only data, which JSON can express

## User stories

### Use different rules for documents and code

As a writer, I want to use different rules for documents and for the comments in code, so that each is checked by guidelines that fit it.

**Acceptance criteria:**

Scenario: When a file matches an entry, only the rules of that entry are used

- Given: The first entry is for `**/*.ts` and enables only rule A. The second is for `**/*` and enables rules A and B. A plugin supports `.ts`.
- When: The user lints `a.ts` and `a.md`, and both files violate A and B.
- Then: `a.ts` has an error of A, and `a.md` has errors of A and B.

Scenario: When two entries give the same preset, options are not shared between them

- Given: The first entry is for `**/*.ts` and enables a preset with `true`. The second is for `**/*` and sets the maximum sentence length of the same preset to 95.
- When: The user lints a `.ts` file.
- Then: The maximum sentence length is the default of the preset.

Scenario: When a file matches several entries, the first one is used

- Given: The first entry is for `src/generated/**` and has no rules. The second is for `src/**` and enables rule A.
- When: The user lints `src/generated/a.md`, which violates A.
- Then: No error is reported.

Scenario: When a file matches no entry, no rule checks it

- Given: The only entry is for `**/*.ts`.
- When: The user lints `a.md`.
- Then: No error is reported for `a.md`, and a notice says that one file matches no entry and names `a.md`.

Scenario: When the configuration is an object, every file uses it

- Given: A configuration that is one object with `rules` and `plugins`.
- When: The user lints any files.
- Then: All of them are checked by those rules and parsed by those plugins.

Scenario: When entries share options in YAML or JavaScript, textlint uses the expanded entries

- Given: A YAML configuration names the rules of the first entry with an anchor, and the second entry refers to them with an alias.
- When: The user lints a file that matches the second entry.
- Then: The file is checked by the same rules as if they were written in both entries.

### Use different plugin options for different files

As a writer, I want to give a plugin different options for different files, so that each file is parsed by the structure it is written in.

**Acceptance criteria:**

Scenario: When a file matches an entry, only the plugin options of that entry are used

- Given: A plugin reads `.html` and can map a tag to a node type. The first entry is for `**/*.custom`, adds that extension, and maps `my-note` to `Paragraph`. The second is for `**/*` and enables the plugin without options.
- When: The user lints `a.custom` and `a.html`, which both have a `my-note` element, with a rule that checks paragraphs.
- Then: The rule checks the element in `a.custom` as a paragraph, and does not in `a.html`.

Scenario: When an entry has no `plugins`, plugins of other entries are not used

- Given: The first entry is for `docs/**` and has only `rules`. The second is for `**/*` and enables a plugin for `.html`.
- When: The user runs textlint for `**/*.html`, which finds `docs/a.html` and `b.html`.
- Then: `b.html` is linted, and `docs/a.html` is skipped.

Scenario: When options are given for a built-in plugin, they apply to the files it reads

- Given: The first entry is for `docs/**` and sets an option of the built-in Markdown plugin. The second is for `**/*` and does not. Both enable the same rules.
- When: The user lints `docs/a.md` and `b.md`.
- Then: `docs/a.md` is parsed with the option, and `b.md` is parsed without it.

Scenario: When a directory is given, files of every entry are found

- Given: Only the entry for `**/*.custom` adds the extension `.custom`. Another entry is for `**/*`.
- When: The user runs textlint with the directory that has `a.custom` and `a.md`.
- Then: Both files are linted.

Scenario: When the chosen plugins do not support a file, the file is skipped

- Given: Only the entry for `src/**` enables a plugin for `.ts`.
- When: The user runs textlint for `**/*.ts`, which finds `src/a.ts` and `test/b.ts`.
- Then: `src/a.ts` is linted. `test/b.ts` is skipped, like any other file that no plugin supports.

### Use different filter rules for different files

As a writer, I want to ignore errors by different conditions in different files, so that a condition for one kind of text does not hide errors in another.

**Acceptance criteria:**

Scenario: When a file matches an entry, only the filter rules of that entry are used

- Given: The first entry is for `docs/**` and enables a filter rule that hides an error. The second is for `**/*` and has no filter rules. Both enable the same rules.
- When: The user lints `docs/a.md` and `b.md`, which both have the error.
- Then: The error is hidden in `docs/a.md` and reported in `b.md`.

### Get the same rules everywhere

As a writer, I want my editor and AI agents to choose the same rules as the CLI, so that I see the same errors in all of them.

**Acceptance criteria:**

Scenario: When an editor passes text and a path, the path decides the rules

- Given: An integration loads the configuration with the Node.js API.
- When: It lints text with the path of a file that matches an entry, and the file is not saved yet.
- Then: The rules of that entry are used.

Scenario: When textlint runs in another directory, the same rules are chosen

- Given: The entry is for `src/**`, and the configuration file is in the root of the project.
- When: The user runs textlint in `src/` with `--config ../.textlintrc.json` for `a.md`.
- Then: The rules of the entry are used, because patterns start from the directory of the configuration file.

Scenario: When a rule is given on the command line, it applies to every file

- Given: The only entry is for `**/*.ts`.
- When: The user runs textlint with `--rule no-todo` for a `.ts` file and a `.md` file.
- Then: `no-todo` checks both files, and the `.ts` file is also checked by the rules of the entry.

Scenario: When the rules for a file change, the cache does not hide new errors

- Given: A file without errors is in the cache.
- When: The user enables a rule that the file violates in the matching entry, and runs textlint with `--cache`.
- Then: The error is reported.

### Find out which rules apply

As a writer, I want to see the rules that apply to a file and mistakes in my configuration, so that I can fix the configuration.

**Acceptance criteria:**

Scenario: When a file is given to `--print-config`, only its configuration is printed

- Given: An entry for `**/*.ts` turns off one rule of a preset.
- When: The user runs `textlint --print-config src/a.ts`.
- Then: The rules, plugins, and filter rules for the file are printed, and the rule that is turned off can be told apart from a rule without options.

Scenario: When an entry is not valid, the error names it

- Given: The second entry has no `files`.
- When: The user runs textlint.
- Then: No file is linted, the command fails, and the error says that `files` of the second entry is missing.

Scenario: When an object has `files`, the error says that a list is needed

- Given: The configuration is one object with `files` and `rules`.
- When: The user runs textlint.
- Then: No file is linted, the command fails, and the error says that `files` can be used only in a list.

Scenario: When a rule in an entry cannot be loaded, the error names it

- Given: An entry enables a rule that is not installed.
- When: The user runs textlint.
- Then: No file is linted, the command fails, and the error gives the entry and the rule.

## KPIs

### Same results as separate configurations

- **Current value:** Not measured, because the value applies to each change of the feature.
- **Target value:** One run with a list gives the same messages as one run for each entry with its own configuration file.
- **Measurement method:** Lint a real project that has both documents and code in both ways, and compare the messages of each file.
- **Measurement period:** When the feature is implemented, and when the choice of an entry changes.

## Functional requirements

### Choose the configuration for a file

**Overview:** The configuration is an object or a list of entries. An object applies to every file. An entry is the same object with `files`, a list of patterns.

```json
[
  {
    "files": ["**/*.custom"],
    "plugins": {
      "html": { "extensions": [".custom"], "tagNames": { "my-note": "Paragraph" } }
    },
    "rules": {
      "preset-ja-technical-writing": { "ja-no-mixed-period": false }
    }
  },
  {
    "files": ["**/*"],
    "plugins": { "html": true },
    "rules": { "preset-ja-technical-writing": true }
  }
]
```

**Input:** The configuration and the path of the file.

**Output:** One set of rules, plugins, and filter rules.

#### Applicable conditions

- Entries are read from top to bottom, and the first entry that matches the file is used. A specific entry is therefore written before a general one.
- `files` is required in every entry. An entry for all remaining files has `**/*` and is written last.
- The entry is used as written. Nothing from another entry is added, so `rules`, `plugins`, or `filters` that the entry does not have are empty.
- A file that matches no entry has no rules, plugins, or filter rules from the configuration.
- When a run of the CLI finds files that match no entry, it prints a notice with their number and some of their paths, so that a file without checks does not look like a file without errors. The notice goes to the standard error output and does not change the exit status or the output of the formatter.
- An entry without rules states that its files are not checked, and the notice does not count them.
- Patterns are globs, relative to the directory of the configuration file, with `/` as the separator on every operating system. They also match files and directories whose names start with a dot. `**/*` matches files in the directory of the configuration file and below, and `../` matches files outside it.
- The built-in plugins for Markdown and plain text are available for every file. Plugins in the configuration are used before them, so options for a built-in plugin apply to the extensions it reads by default. This is the same for an object and a list.
- Rules and plugins given on the command line are added for every file, with the same priority as they have over an object.
- The search for files uses the extensions of the plugins in all entries. A file is then linted only when the plugins chosen for it support it.

#### Exceptional behavior

- An entry without `files`, or with an empty `files`, is an error. So is `files` in an object that is not in a list, because the object applies to every file. Patterns that match no file are not an error, because a run may cover only part of the project.
- A pattern that starts with `!` does not exclude files. The order of the entries expresses exceptions.
- When no entry has rules, textlint reports that there are no rules, as it does for an object without rules.

### Share options between entries

**Overview:** Options that several entries need are written in each entry in JSON. A user who wants to write them once uses YAML anchors and aliases, or variables in JavaScript. textlint has no syntax of its own for sharing.

```yaml
- files: ["**/*.custom"]
  plugins:
    html: { extensions: [".custom"] }
  rules: &rules
    preset-ja-technical-writing: true
- files: ["**/*"]
  plugins:
    html: true
  rules: *rules
```

**Input:** A configuration in YAML or JavaScript.

**Output:** The same list of entries as when the shared options are written in each of them.

### Print the configuration of a file

**Overview:** `--print-config` with the path of a file prints the configuration that applies to that file. Without a path, it prints the whole configuration, including the entries.

**Input:** The configuration and an optional path. The file does not have to exist.

**Output:** JSON on the standard output.

#### Exceptional behavior

More than one path is an error, because the output describes one file.

## Data requirements

### Required data

- **Entry:** Patterns of files, and the rules, plugins, and filter rules for them.
- **File path:** The path of a file, or the path that an integration gives to a text.

### Relationships

A configuration is one object for every file, or a list of entries in order. A file uses at most one entry.

### Personal information

None.

## External service dependencies

None.

## Security considerations

Rules, plugins, and filter rules in entries are packages that textlint loads and runs, like those in an object. Entries do not give a new way to load code.

## Open questions

None.
