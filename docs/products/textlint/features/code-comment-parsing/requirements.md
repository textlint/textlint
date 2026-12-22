# Code comment parsing

[日本語](requirements.ja.md)

## About this document

Code comment parsing converts source code into TxtAST that has only the prose of its comments.
Rules written for documents then check comments too, in any programming language.
It is provided by the official plugin `@textlint/textlint-plugin-comments`.
The parent Product is [textlint](../../product.md).

A programming language is not a document format, but its comments are prose.
People and AI agents write both documents and code, and the same words and expressions should be checked in both.

The plugin finds comments with a table of languages and does not parse the code.
Comment syntax is almost fixed for each language, so the table covers the languages that people use, and a user can add a language to it by configuration.

### Scope

- Finding comments in the languages of the built-in table and in the languages that a user defines
- Deciding which part of a comment is prose
- The nodes that the prose becomes, and their positions in the source code
- Keeping the code unchanged when textlint fixes comments
- Files that have no extension, such as `Dockerfile`

### Out of scope

- Checking the code itself, such as names, string literals, and whether a comment matches the code
- Text in JSX. It is shown to users, but it is not a comment
- Document formats, such as Markdown, HTML, and LaTeX. Their own plugins handle them
- Rules made for comments. Rules are separate packages
- Choosing different rules for each file in one run. A separate configuration file does this
- The properties and conventions shared by all formats. See [TxtAST](../txtast/requirements.md)
- The syntax of Markdown in comments. See [Markdown parsing](../markdown-parsing/requirements.md)

## User stories

### Check comments with the rules for documents

As a developer, I want the comments of my code to be checked with the rules that I use for documents so that the wording is the same in both.

**Acceptance criteria:**

Scenario: When a comment and a string have the same error, only the comment is reported

- Given: A TypeScript file with `const a = "TODO"; // TODO`, and a rule that reports `TODO`
- When: The file is linted
- Then: One error is reported, at the position of the word in the comment

Scenario: When a sentence continues on the next line comment, the lines are one paragraph

- Given: Two consecutive lines `// This is` and `// a sentence.`
- When: The file is parsed
- Then: They become one `Paragraph`, and a rule that splits sentences finds one sentence without `//`

Scenario: When line comments follow code on each line, they are separate paragraphs

- Given: `a(); // first` and `b(); // second` on consecutive lines
- When: The file is parsed
- Then: They become two `Paragraph` nodes

Scenario: When a comment has only text for tools, it is not checked

- Given: A comment `// eslint-disable-next-line no-console`
- When: The file is linted
- Then: No rule receives its text

### Check documentation comments

As a library author, I want only the descriptions of documentation comments to be checked so that types and examples are not reported as wrong prose.

**Acceptance criteria:**

Scenario: When a comment has a tag with a type and a name, only its description is prose

- Given: A JSDoc comment with `@param {string} name - the user name`
- When: The file is parsed
- Then: The prose is `the user name`

Scenario: When a comment has an example, the example is not prose

- Given: A JSDoc comment with code after `@example`
- When: The file is parsed
- Then: No `Str` contains the code

### Fix comments without breaking the code

As a developer, I want `--fix` to change only the prose of comments so that I can apply it to a whole repository.

**Acceptance criteria:**

Scenario: When comments are fixed, the code stays the same

- Given: A file with code and comments, and rules that fix prose
- When: `textlint --fix` runs
- Then: Every character outside the prose of comments is the same as before

Scenario: When a fix would end the comment, it is not applied

- Given: A comment `/* foo */`, and a rule that replaces `foo` with `*/`
- When: `textlint --fix` runs
- Then: The file does not change, and the error is reported without a fix

### Add a language

As a user of a language that is not built in, I want to define its comments in the configuration so that I do not need to write a plugin.

**Acceptance criteria:**

Scenario: When a language is defined, files with its extension are checked

- Given: A definition with the extension `.foo` and the line comment `--`
- When: A `.foo` file is linted
- Then: The text after `--` is checked

Scenario: When an extension is mapped to a built-in language, files with it are read as the language

- Given: The option that maps `.inc` to `php`
- When: A `.inc` file is linted
- Then: Its comments are found as comments of PHP

Scenario: When a definition has a mistake, the user learns where it is

- Given: A definition with an unknown property
- When: textlint starts
- Then: textlint fails with an error that names the property and lists the available properties

### Check code from untrusted contributors

As a developer who runs textlint in CI, I want any source file to be read in a time proportional to its size so that a pull request cannot stall the check.

**Acceptance criteria:**

Scenario: When a crafted file is made longer, the time grows in proportion to the size

- Given: A file that repeats a marker of comments or literals
- When: The file is made four times longer and parsed
- Then: Parsing takes about four times longer, not sixteen times

## KPIs

### Coverage of languages

- **Target value:** Every language in the top 50 of the TIOBE Index that is written as text and has comments is in the built-in table.
- **Measurement method:** Compare the index with the table.
- **Measurement period:** When the table changes.

### Correctness of the comments

- **Target value:** On real source code, the comments are the same as those of a tokenizer made for the language, except for differences that are explained.
- **Measurement method:** Compare the characters in comments with a syntax highlighter on open source repositories of each language.
- **Measurement period:** When the scanner or a built-in definition changes.

### Safety of fixes

- **Target value:** No character outside the prose of comments changes, for any fix.
- **Measurement method:** Fix open source repositories with published rules, and with a rule that writes the ends of comments and line endings. Compare the code before and after.
- **Measurement period:** When the scanner, the reading of comments, or the handling of fixes changes.

### Conformance to the TxtAST conventions

- **Target value:** `@textlint/ast-tester` accepts the AST of every file of the same repositories.
- **Measurement method:** Run the tester on each AST.
- **Measurement period:** When the parser changes.

## Functional requirements

### Find comments

**Overview:** Find the comments in the source code of a language.

**Input:** The text of a file, and its extension or file name.

**Output:** The range of each comment.

#### Applicable conditions

##### Languages

A file is read with the language of its extension. A file without an extension is read with the language of its file name.
When languages share an extension, such as `.m` of Objective-C and MATLAB, the content of the file decides the language.

The extensions of document formats are not in the built-in table.

##### Literals and embedded languages

A marker of comments in a string, a character, a regular expression, or a heredoc is not a comment.
Code in a string, such as `${...}` of a template literal, can have comments.
A part in another language, such as `<script>` in Vue and `<?php ?>` in PHP, is read with that language.

##### Documentation strings

A string that is the documentation of the code by the syntax of the language is a comment.
Docstrings of Python, `@doc` of Elixir, and descriptions of GraphQL are such strings.

#### Exceptional behavior

##### Comment without its end

A block comment without its end continues until the end of the file.

##### Unusual code

The plugin does not parse the code, so it may misread a literal that the definition of the language does not describe.
It never throws an error for the content of a file.

### Read the prose of comments

**Overview:** Decide which part of each comment is prose, and convert it into nodes.

**Input:** The comments of a file.

**Output:** A `Document` that follows [TxtAST](../txtast/requirements.md). Its children are only the nodes of the prose and `Comment` nodes.

#### Applicable conditions

##### Unit of prose

- A block comment is one document.
- Line comments with the same marker on consecutive lines are one document.
- A line comment after code starts a new document. The following line comments belong to it only when they start at the same column and have no code before them.

Each document is read as Markdown after the markers, the decoration, and the common indent are removed.
Markdown is used for every language, because most documentation comments use its lists and code, and plain sentences are the same in it.

##### What is not prose

| Part | Example |
| --- | --- |
| Markers and decoration | `//`, ` * ` at the start of lines, `=====`, and the edges of a box |
| Shebang | `#!/bin/sh` |
| Directives for tools | `eslint-disable`, `@ts-expect-error`, `noqa`, `//go:generate` |
| License notice | From the paragraph with the copyright or the license to the end of the comment |
| Commented-out code | `// const a = 1;` |
| Types and names of documentation tags | `@param {string} name -` |
| Tags whose content is not prose | `@example`, `@see`, `@author` |
| Tags of blocks in HTML and XML documentation comments, and content of code blocks | `<summary>`, `<p>`, `<code>` on several lines |
| Examples of a REPL | From `>>> f(1)` to the next empty line |

Commented-out code is found by the look of one line.
A line that can be prose is read as prose, because losing an error in prose is worse than reading a line of code.
A tag of a block, such as `<p>`, separates prose. A tag in a sentence, such as `<b>`, stays as an `Html` node, as in Markdown.
The lines of a Markdown code block are not removed. They stay in the `CodeBlock` node as they are written.

##### Nodes

A comment itself is not a node. The prose in it becomes nodes, and these are children of `Document` in source order.

| Part of the source code | Node |
| --- | --- |
| The whole file | `Document` |
| Prose of a comment | `Paragraph` with `Str` |
| A line ending in a paragraph, with the markers of the next line | `Break` |
| The description of a documentation tag | A `Paragraph` of its own |
| Markdown in a comment, such as a header, a list, or code | The node of Markdown, such as `Header`, `List`, `Code`, or `CodeBlock` |
| `textlint-disable` and `textlint-enable` comments | `Comment` |
| Code, and [what is not prose](#what-is-not-prose) | No node |

For example, `// This is` and `` // a `pen`. `` on consecutive lines become this tree.

```text
Document
└── Paragraph
    ├── Str    "This is"
    ├── Break  "\n// "   (value: "\n")
    ├── Str    "a "
    ├── Code   "`pen`"   (value: "pen")
    └── Str    "."
```

The nodes are those of [Markdown parsing](../markdown-parsing/requirements.md), with these differences.

- `raw`, `range`, and `loc` are of the source code. A node of several lines has the markers between its lines in `raw`.
- `Str` is in one line. `Str` never contains a marker.
- A line ending in prose is a `Break` between `Str` nodes. Its `raw` is the line ending and the markers until the prose of the next line, and its `value` is `"\n"`. A rule that joins the `value` of nodes gets the prose as it is read.

##### Directives for textlint

A comment that starts with `textlint-disable` or `textlint-enable` is a `Comment` node, and its `value` is the text without the markers.
A filter rule that uses `Comment` nodes works in every language.

#### Exceptional behavior

##### No comments

When a file has no prose in comments, `Document` has no children.

##### BOM

A BOM at the start of the file is removed, and offsets do not count it.

### Fix comments

**Overview:** Give textlint only the fixes that keep the code unchanged.

**Input:** The messages of rules.

**Output:** The same messages. A message whose fix is unsafe has no fix.

#### Applicable conditions

A fix is safe when all of these are true.

- It changes only the prose of one line.
- It does not write a line ending, or a backslash at the end of a line.
- The end of the comment stays at the same place, also when other fixes of the same line are applied together.

The same conditions apply to each suggestion.

### Configure languages

**Overview:** A user sets the language of files and defines languages with the options of the plugin.

**Input:** `extensions` maps an extension or a file name to the name of a language, or to `false`. `languages` maps a name to a definition.

**Output:** The languages that the plugin uses.

#### Applicable conditions

- `false` excludes files with the extension.
- A definition replaces the built-in language of the same name.
- For an extension that a built-in language also has, the definition of the user is used.
- The format of a definition is the same as that of the built-in table, and it can be written in JSON.

#### Exceptional behavior

An unknown language, an unknown property, or a value of a wrong type is an error that names it.

### Lint files without an extension

**Overview:** textlint passes a file without an extension to the plugin that supports its file name.

**Input:** A path, a directory, or standard input with a file name.

**Output:** The results of the file.

#### Applicable conditions

A plugin supports a file name by returning it from `availableExtensions()`.
In a directory, textlint finds the files with the supported extensions and the supported file names.
A file name that starts with a dot, such as `.bashrc`, looks the same as an extension, so it is supported only by its path.

## Data requirements

### Required data

- **Source code:** The text of a file. It is not stored after the file is linted.
- **Definition of a language:** The extensions, comments, and literals of a language.

### Relationships

A language has several extensions, and several languages can share an extension.
A language can contain parts in another language.

### Personal information

None. Comments may have names of people, and the plugin does not collect them or send them.

## External service dependencies

None. Parsing runs locally and does not use any network service.

## Security considerations

textlint runs on code from untrusted contributors in CI, so a crafted file must not stall parsing.
Time must stay proportional to the size of the file for the built-in languages.
A definition of a user can have a regular expression, and the user is responsible for its time.

A fix must not turn prose into code, because a comment that ends early runs the rest of its text as code.

## Open questions

### Different rules for documents and code in one run

- **What is open:** Whether textlint gets a way to set rules for each file pattern in one configuration.
- **Interim treatment:** Users run textlint twice, with a separate configuration file for code.
- **Revisit condition:** When users ask for it after they use the plugin, or when an editor integration needs one configuration.
- **Who decides:** azu.

### Enabling the plugin by default

- **What is open:** Whether textlint has the plugin built in, as it has Markdown and plain text.
- **Interim treatment:** Users install and enable the plugin. Linting a directory then does not start to check code after an update of textlint.
- **Revisit condition:** When the plugin has been used in real projects, and before a major version.
- **Who decides:** azu.
