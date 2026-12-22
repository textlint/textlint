# Code comment parsing design

[日本語](design.ja.md)

## About this document

This design explains how `@textlint/textlint-plugin-comments` meets the [Code comment parsing Requirements](requirements.md) of the [textlint Product](../../product.md).

### Audience

People and agents who change the plugin, add a language to it, or change how textlint finds files.

### Prerequisites

- The [TxtAST Requirements](../txtast/requirements.md), especially the position conventions
- The [Markdown parsing Requirements](../markdown-parsing/requirements.md)

### Outside this document

How Markdown is parsed, and how the kernel runs rules and applies fixes.

## Implementation approach

The feature is a plugin, and the kernel and the rules do not know about source code.
The only change outside the plugin is how textlint finds files without an extension.

The plugin converts source code in three steps, and each step has one responsibility.

1. **Scanner:** finds the ranges of comments. It knows languages and does not know prose.
2. **Comment reader:** finds the ranges of prose in comments. It knows how people write comments and does not know languages.
3. **AST builder:** parses the prose as Markdown and moves the nodes to the positions in the source code.

Every step works with offsets of the source code, so no step has to find a position again from a text.

After the rules run, the **fix guard** removes the fixes that can change the code.

### Scanner

The scanner makes one regular expression from the definition of a language.
Its alternatives are the starts of comments, literals, and embedded parts, and the scanner jumps from one match to the next.
A character that starts nothing is never looked at by the scanner itself.

The scanner has a stack of frames, because code and literals can nest.

- A **code frame** looks for the starts. A line comment continues until the line ending, and a block comment until its end. A nested comment counts its depth.
- A **string frame** looks for the end of the literal, an escape, and the start of an interpolation. An interpolation pushes a code frame, which ends at the bracket that closes it.
- An **embedded part** pushes a code frame with the definition of the other language.

A literal that is not multiline ends at the line ending even without its end.
A mistake of the scanner then stays in one line in most cases.

### Comment reader

The reader first groups comments into documents, as the [unit of prose](requirements.md#unit-of-prose) says.
It keeps a document as a list of lines, and each line is a range of the source code.
Removing a marker, an indent, or a type moves the start or the end of a line. A line that is not prose becomes an empty line, which ends a paragraph in Markdown.
So the prose is always a part of the source code, and no text is rewritten.

A tag of a documentation comment starts a new document, because its description is separate from the text before it.

Directives for tools, license notices, and commented-out code are found by patterns on one line.
The patterns do not depend on the language, because tools and habits are shared by languages.

### AST builder

The builder joins the lines of a document with `\n` and parses the text with `@textlint/markdown-to-ast`.
An offset in this text belongs to one line, and the line has its offset in the source code, so a binary search converts the offset.

`Str` of several lines is split at each line ending into `Str` and `Break`.
Without this, `raw` of `Str` would have the markers of the next line, and a rule would report `//` as prose.
`Break` covers everything between two `Str` nodes, so the nodes have no gap, and a rule that maps the joined text to positions gets right positions.

### Fix guard

textlint applies fixes to the source code after `postProcess`, so the plugin can remove a fix there.
The guard finds the line of prose that contains the range of the fix, and checks the [conditions of a safe fix](requirements.md#fix-comments).

For the end of the comment, the guard applies the fix to the line and searches for the terminators again.
The fix is safe when they are found at the same places as before.
This also finds a terminator that is made from the fix and the text around it, such as `*` before `/`.
When fixes of one line are safe alone but not together, all of them are removed.

### Files without an extension

`availableExtensions()` of a plugin returns extensions and file names.
textlint uses the extension of a path, or the file name when the path has no extension, everywhere it looks for a plugin.
For a directory, textlint adds a glob pattern for each file name to the pattern for the extensions.
When no plugin returns a file name, the patterns are only those of the extensions, so finding files takes no additional time.

## Architecture and sequence diagrams

```mermaid
sequenceDiagram
    participant K as Kernel
    participant P as Plugin
    participant S as Scanner
    participant R as Comment reader
    participant B as AST builder
    participant F as Fix guard
    K->>P: preProcess(source code)
    P->>S: scan with the definition of the language
    S-->>P: ranges of comments
    P->>R: read comments
    R-->>P: lines of prose
    P->>B: build with the lines
    B-->>K: TxtAST with positions in the source code
    K->>K: run rules
    K->>P: postProcess(messages)
    P->>F: check fixes with the lines
    F-->>K: messages without unsafe fixes
    K->>K: apply fixes to the source code
```

## Data model and ER diagrams

No diagram is needed, because each step gives a flat list to the next one.

- **Language definition:** `extensions`, `detect`, `lineComments`, `blockComments`, `strings`, and `embedded`. It is plain data. A start is a text or a `pattern`, which is the source of a regular expression.
- **Comment:** the type (`line` or `block`), its range, the range without the markers, and the texts that end it.
- **Prose block:** the lines of one document, and the comment that they are from.
- **Directive block:** the range and the text of a `textlint-disable` or `textlint-enable` comment.

## APIs and interfaces

### Plugin

The package exports a `Processor` by default, and the types of its options.
`availableExtensions()` returns the extensions and the file names of all languages.
`processor(ext)` returns `preProcess` and `postProcess`.

`postProcess` receives only messages, so the processor keeps the lines of prose of the last `preProcess`.
The kernel creates a processor for each text, so results of different files do not mix.

### Options

`extensions` is `Record<string, string | false>`, and `languages` is `Record<string, LanguageDefinition>`.
The built-in table has the type `Record<string, LanguageDefinition>` too, so a user can copy a built-in definition and change it.
The options are checked when the processor is created, before any file is read.

## External service integration

None. The plugin depends on `@textlint/markdown-to-ast` and the types of textlint.
It uses only ECMAScript built-ins, so it runs in browsers.

## Data handling

The text and the lines of prose are kept until the processor of the file is released. Nothing is written to a file or sent.

## Authentication and authorization notes

None. Parsing has no access control.

## Security considerations

The [security considerations of the Requirements](requirements.md#security-considerations) ask for time proportional to the size.

- The scanner always moves forward. An end that is searched for in the whole text, such as the end of a heredoc, is searched for only a limited number of times when it is not found.
- A built-in pattern that looks back over spaces first checks the character at its position. Without this check, it would look back from every space.
- A pattern that can continue to the end of the text has a limit of length, or stops at its own start.
- The patterns of the comment reader are not used for a very long line. Such a line is read as prose as it is.

The fix guard is the protection against a fix that turns prose into code.

## Deployment notes

A change to the nodes breaks rules, so it follows the same policy as other parsers.
A new built-in extension makes textlint check more files, so it is released in a minor version and listed in the release notes.

## Alternatives considered

### Use a parser or a grammar for each language

A parser, such as tree-sitter, finds comments exactly.
It was not chosen because each language needs a grammar of its own, which makes the package large, needs WebAssembly or a native module, and prevents a user from adding a language by configuration.
Comments and literals are a small part of a language, and a table is enough for them.

### Build it into the core

The kernel could extract comments before it calls a plugin.
It was not chosen because the core does not depend on any language, and a plugin can do everything that is needed.
Only finding files by their name is in textlint, because a plugin cannot do it, and it helps every plugin.

### Give rules the text without the code

`preProcess` can return an intermediate text and its AST, so the plugin could return only the prose.
It was not chosen because textlint applies fixes to the intermediate text, and positions would have to be converted for every message.

### Put a document in the AST for each comment

Each comment could be a node that contains its paragraphs.
It was not chosen because rules expect paragraphs, lists, and headers as children of `Document`, and some rules look only at them.

### Read comments as plain text

Plain text does not misread `*` or `_` in comments.
It was not chosen because each line would be a paragraph, so a sentence of two lines would be split, and code in backquotes would be checked as prose.

## Open questions

None.
