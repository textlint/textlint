# Per-file rules design

[日本語](design.ja.md)

## About this document

This design explains how textlint chooses a set of rules for each file.
It implements the [per-file rules requirements](requirements.md) of [textlint](../../product.md).

### Audience

Maintainers of the configuration loader, the kernel descriptor, and the CLI, and developers of integrations.

### Prerequisites

Familiarity with `.textlintrc` and with `loadTextlintrc` and `createLinter`.

### Outside this document

How a rule package is resolved, and how the kernel runs rules on a text.

## Implementation approach

The sets are loaded together with the configuration, and the set for a file is chosen just before the kernel lints it.
The kernel still receives one flat list of rules for each text, so rules, plugins, and the kernel do not know about per-file rules.

The choice happens inside `createLinter`.
Editors and the MCP server already use `loadTextlintrc` and `createLinter`, so they get per-file rules without a change of their own.

No code merges two sets.
The choice returns one of the lists as it is, which keeps the behavior explainable by reading the configuration.

## Architecture and sequence diagrams

The flow is a straight line, so a list describes it.

1. The configuration loader checks the entries of `fileRules` and loads the rules of each entry in the same way as the outer `rules`.
2. `loadTextlintrc` puts the outer rules and the entries into one descriptor.
3. The CLI adds the rules of the command line to the outer rules and to every entry.
4. `createLinter` prepares the kernel options of each set once.
5. For each file, `createLinter` finds the first entry that matches the path and passes its options, or the options of the outer rules, to the kernel.

## Data model and ER diagrams

`TextlintKernelDescriptor` holds the entries next to the outer rules, plugins, and filter rules.
An entry has the patterns and a list of rules, and the order of entries is the order in the configuration.

A preset in two entries becomes two lists of rules with different options.
The rule modules themselves are shared, because Node.js loads a module once.
Data that a rule module keeps, such as a dictionary, is therefore not loaded again for each entry.

## APIs and interfaces

### Configuration loader

The type of the configuration gains an optional `fileRules`.
The result of loading has the entries only when the configuration has them, so existing callers see the same result as before.

An error in `fileRules` includes the position of the entry in the list.
`loadTextlintrc` throws this error.
Other failures of loading make it return only the built-in plugins, and the CLI then says that there are no rules, which does not tell the user what to fix.

### Kernel descriptor

The descriptor gains a method that returns the descriptor for one file.
The caller passes a function that tests patterns, because matching paths needs Node.js and the kernel also runs in browsers.
The returned descriptor has one list of rules and no entries.

`concat`, which combines the command line and the configuration, adds the outer rules of one side to the entries of the other.
The existing priority applies: when both sides have the same rule, the first one wins.
The check for "no rules" looks at the outer rules and at all entries.

`toKernelOptions` keeps returning the outer rules.
An integration that passes the descriptor to the kernel directly, without `createLinter`, uses the outer rules for every file unless it chooses the descriptor first.

### Matching

The path is made relative to the directory of the configuration file, and its separators are changed to `/`.
When the descriptor has no such directory, the current directory of the linter is used.
A path given to `lintText` can be relative, and is resolved from the current directory of the linter.

Patterns are matched with minimatch, which the search for files also uses through glob.
Names that start with a dot match, as in the search.
Negation and comments in patterns are turned off, so a pattern has only one meaning.

### Printed configuration

`--print-config` accepts a path as the argument of the command, and prints the descriptor chosen for it.

The JSON of a descriptor marks a rule that is turned off.
Without the mark, a rule that is off and a rule without options look the same.
Enabled rules keep their form, so tools that read the JSON continue to work.

### Cache

The hash of the configuration is made from the JSON of the whole descriptor, including the entries.
Any change of `fileRules` makes the whole cache invalid.
The mark for a rule that is turned off is part of the hash, so turning a rule on also makes the cache invalid.

## External service integration

None.

## Data handling

None. The entries live as long as the descriptor.

## Authentication and authorization notes

None.

## Security considerations

Patterns come from the configuration of the project, which can already load and run code. They need no protection against untrusted input.

## Deployment notes

Versions of textlint without this feature ignore `fileRules` and use the outer `rules` for every file.
The documentation of the feature states the first version that supports it.

`@textlint/script-compiler`, which builds a configuration into a script for browsers, uses the outer rules only.

## Alternatives considered

### Merge overrides into the outer rules

Biome, ESLint, and oxlint merge the settings that match a file, so a user writes only the difference.
In textlint, a set of rules contains presets, and a preset has options for each of its rules and its own defaults.
Replacing the options of a preset as a whole loses options that the user wrote in the outer rules.
Merging them deeply needs a decision for every list, such as whether allowed words are added or replaced.
textlint already does not merge the options of a user with those of a preset, and per-file rules follow the same principle.

The cost of not merging is that shared options are written twice.
A user with many shared options can write the configuration in JavaScript and share them with a variable, where the way they are combined is visible.

### An array as the whole configuration

ESLint uses an array of objects, each with optional patterns.
It changes the form of every configuration and also needs rules for combining plugins and filter rules, while only the rules need to differ.

### The nearest configuration file

oxlint uses the configuration file nearest to each file.
It does not merge, but it cannot separate a README and code in the same directory, and an editor has to find several files.

### Rules in the options of a plugin

Writing rules in the options of the plugin for code needs no patterns.
It cannot separate two groups of documents in the same format, such as articles and books.

### A configuration file for each kind of text

Running textlint once for each configuration needs no change.
Editors load one configuration for a project, so they cannot use this method.

## Open questions

None. The name of the key is an open question of the requirements.
