# Per-file rules and plugin options

[日本語](requirements.ja.md)

## About this document

This feature lets one configuration use different rules and different plugin options for different files.
A project often keeps several kinds of text together, such as documents and the comments in source code, or articles and books.
Each kind follows its own writing guidelines, so one set of rules reports too much on one of them or too little on the other.
Files that one plugin reads can also need different options, such as HTML files and templates with their own tags.
The parent Product is [textlint](../../product.md).

The feature chooses one complete set of rules and one complete set of plugins for each file, and never merges two sets.
A reader of the configuration can then see every rule that applies to a file in one place, and every plugin in another.

### Scope

- Writing several sets of rules in `rules`, each for files that match patterns, in every configuration format that textlint reads
- Writing several sets of plugins and their options in `plugins`, in the same form
- Choosing the sets for a file, in the CLI, editors, the MCP server, and the Node.js API
- Showing the rules and plugins that apply to a file

### Out of scope

- Merging sets, inheriting from another configuration, and reading a configuration file in each directory
- Changing filter rules for each file. They are shared by all files
- Choosing which files textlint checks. The arguments of the command, `.textlintignore`, and plugins decide this
- Configuration files written in TypeScript. The feature needs only data, which JSON can express

## User stories

### Use different rules for documents and code

As a writer, I want to use different rules for documents and for the comments in code, so that each is checked by guidelines that fit it.

**Acceptance criteria:**

Scenario: When a file matches an entry, only the rules of that entry are used

- Given: The first entry is for `**/*.ts` and enables only rule A. The second has no `files` and enables rules A and B. A plugin supports `.ts`.
- When: The user lints `a.ts` and `a.md`, and both files violate A and B.
- Then: `a.ts` has an error of A, and `a.md` has errors of A and B.

Scenario: When two entries give the same preset, options are not shared between them

- Given: The entry without `files` sets the maximum sentence length of a preset to 95. The entry for `**/*.ts` enables the same preset with `true`.
- When: The user lints a `.ts` file.
- Then: The maximum sentence length is the default of the preset.

Scenario: When a file matches several entries, the first one is used

- Given: The first entry is for `src/generated/**` and has no rules. The second is for `src/**` and enables rule A.
- When: The user lints `src/generated/a.md`, which violates A.
- Then: No error is reported.

Scenario: When a file matches no entry, no rule checks it

- Given: The only entry is for `**/*.ts`.
- When: The user lints `a.md`.
- Then: No error is reported for `a.md`.

Scenario: When `rules` is an object, every file uses the same rules

- Given: A configuration whose `rules` is an object of rule names and options.
- When: The user lints any files.
- Then: All of them are checked by those rules.

### Use different plugin options for different files

As a writer, I want to give a plugin different options for different files, so that each file is parsed by the structure it is written in.

**Acceptance criteria:**

Scenario: When a file matches an entry of `plugins`, only the options of that entry are used

- Given: A plugin reads `.html` and can map a tag to a node type. The first entry of `plugins` is for `**/*.custom`, adds that extension, and maps `my-note` to `Paragraph`. The second has no `files` and enables the plugin without options.
- When: The user lints `a.custom` and `a.html`, which both have a `my-note` element, with a rule that checks paragraphs.
- Then: The rule checks the element in `a.custom` as a paragraph, and does not in `a.html`.

Scenario: When `rules` is an object, `plugins` can still be a list

- Given: `rules` is an object, and `plugins` is a list with an entry for `**/*.custom`.
- When: The user lints `a.custom` and `a.html`.
- Then: Both files are checked by the same rules, and each is parsed with its own options.

Scenario: When options are given for a built-in plugin, they apply to the files it reads

- Given: An entry of `plugins` for `docs/**` sets an option of the built-in Markdown plugin.
- When: The user lints `docs/a.md` and `b.md`.
- Then: `docs/a.md` is parsed with the option, and `b.md` is parsed without it.

Scenario: When a directory is given, files of every entry are found

- Given: Only the entry for `**/*.custom` adds the extension `.custom`.
- When: The user runs textlint with the directory that has `a.custom` and `a.md`.
- Then: Both files are linted.

Scenario: When the chosen plugins do not support a file, the file is skipped

- Given: Only the entry for `src/**` enables a plugin for `.ts`.
- When: The user runs textlint for `**/*.ts`, which finds `src/a.ts` and `test/b.ts`.
- Then: `src/a.ts` is linted. `test/b.ts` is skipped, like any other file that no plugin supports.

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
- Then: The set of rules of the entry and the set of plugins for the file are printed, and the rule that is turned off can be told apart from a rule without options.

Scenario: When an entry is not valid, the error names it

- Given: The second entry has no `rules`.
- When: The user runs textlint.
- Then: No file is linted, the command fails, and the error says that `rules` of the second entry is missing.

Scenario: When an entry can never be used, the error names it

- Given: The first entry has no `files`, and the second is for `**/*.ts`.
- When: The user runs textlint.
- Then: No file is linted, the command fails, and the error says that the second entry is never used because the first one matches every file.

Scenario: When a rule in an entry cannot be loaded, the error names it

- Given: An entry enables a rule that is not installed.
- When: The user runs textlint.
- Then: No file is linted, the command fails, and the error gives the entry and the rule.

## KPIs

### Same results as separate configurations

- **Current value:** Not measured, because the value applies to each change of the feature.
- **Target value:** One run with per-file rules gives the same messages as one run for each set of rules with its own configuration file.
- **Measurement method:** Lint a real project that has both documents and code in both ways, and compare the messages of each file.
- **Measurement period:** When the feature is implemented, and when the choice of rules changes.

## Functional requirements

### Choose a set of rules for a file

**Overview:** `rules` in the configuration is an object, which is one set of rules for every file, or a list of entries. Each entry has `rules`, a set of rules in the form of the object, and optional `files`, a list of patterns.

```json
{
  "plugins": { "@textlint/comments": true },
  "rules": [
    {
      "files": ["**/*.{js,ts}"],
      "rules": {
        "preset-ja-technical-writing": { "ja-no-mixed-period": false }
      }
    },
    {
      "rules": {
        "preset-ja-technical-writing": true
      }
    }
  ]
}
```

**Input:** The configuration and the path of the file.

**Output:** One set of rules.

#### Applicable conditions

- Entries are read from top to bottom, and the first entry that matches the file is used. A specific entry is therefore written before a general one.
- An entry without `files` matches every file, so it is written last.
- The set is used as written. Nothing from another entry is added.
- A file that matches no entry has no rules from the configuration.
- Rules given on the command line are added for every file, with the same priority as they have over an object of `rules`.
- Patterns are globs, relative to the directory of the configuration file, with `/` as the separator on every operating system. They also match files and directories whose names start with a dot. A configuration file in a subdirectory uses `../` to match files outside it.
- An entry with an empty `rules` turns off all rules of the configuration for its files.

#### Exceptional behavior

- An entry without `rules`, or with an empty `files`, is an error. So is an entry after one without `files`, because it is never used. Patterns that match no file are not an error, because a run may cover only part of the project.
- A pattern that starts with `!` does not exclude files. The order of the entries expresses exceptions.

### Choose plugins for a file

**Overview:** `plugins` in the configuration is an object or a list of names, which is one set of plugins for every file, or a list of entries. Each entry has `plugins`, a set of plugins in the form of the object or the list of names, and optional `files`.

```json
{
  "plugins": [
    {
      "files": ["**/*.custom"],
      "plugins": {
        "html": { "extensions": [".custom"], "tagNames": { "my-note": "Paragraph" } }
      }
    },
    {
      "plugins": { "html": true }
    }
  ],
  "rules": {
    "preset-ja-technical-writing": true
  }
}
```

**Input:** The configuration and the path of the file.

**Output:** One set of plugins with their options.

#### Applicable conditions

- The first entry that matches the file is used, by the same conditions as for `rules`: the order, an entry without `files`, the patterns, and no merging.
- `plugins` and `rules` are chosen separately. Either of them can be a list while the other is not, and a file can match different positions in the two lists.
- The built-in plugins for Markdown and plain text are available for every file, including files that match no entry. Plugins in the configuration are used before them, so options for a built-in plugin apply to the extensions it reads by default.
- Plugins given on the command line are added for every file, with the same priority as they have over an object of `plugins`.
- The search for files uses the extensions of the plugins in all entries. A file is then linted only when the plugins chosen for it support it.

#### Exceptional behavior

- The errors for entries of `rules` apply to entries of `plugins` as well. The error says which of the two lists it is about.
- A list that has both names and entries is an error.

### Print the configuration of a file

**Overview:** `--print-config` with the path of a file prints the configuration with the set of rules and the set of plugins for that file. Without a path, it prints the whole configuration, including the entries.

**Input:** The configuration and an optional path. The file does not have to exist.

**Output:** JSON on the standard output.

#### Exceptional behavior

More than one path is an error, because the output describes one file.

## Data requirements

### Required data

- **Entry:** A set of rules or a set of plugins, and optional patterns of files.
- **File path:** The path of a file, or the path that an integration gives to a text.

### Relationships

A configuration has one set of rules for every file, or a list of entries in order, and the same for plugins. A file uses at most one entry of each list.

### Personal information

None.

## External service dependencies

None.

## Security considerations

Rules and plugins in entries are packages that textlint loads and runs, like those in an object. Entries do not give a new way to load code.

## Open questions

- **Filter rules for each file:** Filter rules are shared by all files. `filters` can take the same form of a list when it is needed. Revisit when a real project needs different filter rules for different files. azu decides.
