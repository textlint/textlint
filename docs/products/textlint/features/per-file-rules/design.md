# Per-file rules and plugin options design

[日本語](design.ja.md)

## About this document

This design explains how textlint chooses a set of rules and a set of plugins for each file.
It implements the [per-file rules and plugin options requirements](requirements.md) of [textlint](../../product.md).

### Audience

Maintainers of the configuration loader, the kernel descriptor, and the CLI, and developers of integrations.

### Prerequisites

Familiarity with `.textlintrc` and with `loadTextlintrc` and `createLinter`.

### Outside this document

How a rule package is resolved, and how the kernel runs rules on a text.

## Implementation approach

The sets are loaded together with the configuration, and the sets for a file are chosen just before the kernel lints it.
The kernel still receives one flat list of rules and one flat list of plugins for each text, so rules, plugins, and the kernel do not know that they were chosen by file.

The choice happens inside `createLinter`.
Editors and the MCP server already use `loadTextlintrc` and `createLinter`, so they get the feature without a change of their own.

No code merges two sets.
The choice returns one of the lists as it is, which keeps the behavior explainable by reading the configuration.

## Architecture and sequence diagrams

The flow is a straight line, so a list describes it.

1. When `rules` or `plugins` is a list of entries, the configuration loader checks the entries and loads the packages of each entry in the same way as an object.
2. `loadTextlintrc` puts the entries into one descriptor, and adds the built-in plugins after the plugins of every entry.
3. The CLI adds the rules and plugins of the command line for every file.
4. `createLinter` searches for files with the extensions of all plugins.
5. For each file, `createLinter` finds the first matching entry of each list and passes the rules and the plugins to the kernel. When no entry matches, only the rules of the command line, or the plugins of the command line and the built-in ones, are left.
6. When none of the chosen plugins supports the file, `createLinter` skips it.

The kernel options of a pair of entries are prepared once and reused, because many files share the same pair.

## Data model and ER diagrams

`TextlintKernelDescriptor` holds the entries of rules and the entries of plugins next to the filter rules.
An entry has the patterns and a list of rules or plugins, and the order of entries is the order in the configuration.
An object is held as it is without entries, so a configuration without a list follows the same path as before.

The descriptor also has one list of rules and one list of plugins for callers that do not choose by file.
For a list of entries, it is the set of the entry without `files`, or an empty list when there is no such entry.

A preset in two entries becomes two lists of rules with different options.
The rule modules themselves are shared, because Node.js loads a module once.
Data that a rule module keeps, such as a dictionary, is therefore not loaded again for each entry.

## APIs and interfaces

### Configuration loader

The type of `rules` in the configuration becomes an object or a list of entries.
A list can be told apart from an object by its type, so no other key marks the form.
The result of loading has the entries only when `rules` is a list, so callers that load an object see the same result.
A developer who reads `rules` from the raw configuration has to handle both forms.

An error in an entry includes its position in the list.
`loadTextlintrc` throws this error.
When an object of `rules` fails to load, it returns only the built-in plugins, and the CLI then says that there are no rules, which does not tell the user what to fix.

`plugins` can already be a list of names.
A list of entries is told apart by its members: a name is a string, and an entry is an object.

### Kernel descriptor

The descriptor gains a method that returns the descriptor for one file.
The caller passes a function that tests patterns, because matching paths needs Node.js and the kernel also runs in browsers.
The returned descriptor has one list of rules, one list of plugins, and no entries.

`concat`, which combines the command line and the configuration, adds the rules and plugins of the command line to every entry, and keeps them for files that match no entry.
The existing priority applies: when both sides have the same rule, the first one wins.
The check for "no rules" looks at all entries.

`toKernelOptions` returns the list of rules for callers that do not choose by file.
An integration that passes the descriptor to the kernel directly, without `createLinter`, uses the entry without `files` for every file unless it chooses the descriptor first.

`availableExtensions` returns the extensions of the plugins in all entries.
Editors use it to decide which files to lint, and the search for files uses it as well.

The plugins of the configuration come before the built-in ones.
The kernel uses the first plugin that supports an extension, so with the built-in ones first, options for the Markdown plugin would have no effect on `.md` files.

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
Any change of the entries makes the whole cache invalid.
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

Versions of textlint without this feature cannot load a list of entries. They fail without linting a file, so files are not checked by the wrong rules or options.
The documentation states the first version that supports a list. It also explains that only the first matching entry is used, because ESLint merges all matching objects of its list.

`@textlint/script-compiler`, which builds a configuration into a script for browsers, uses only the entry without `files`.

## Alternatives considered

### Merge overrides into the rules

Biome, ESLint, and oxlint merge the settings that match a file, so a user writes only the difference.
In textlint, a set of rules contains presets, and a preset has options for each of its rules and its own defaults.
Replacing the options of a preset as a whole loses options that the user wrote for all files.
Merging them deeply needs a decision for every list, such as whether allowed words are added or replaced.
textlint already does not merge the options of a user with those of a preset, and per-file rules follow the same principle.

The cost of not merging is that shared options are written twice.
A user with many shared options can write the configuration in JavaScript and share them with a variable, where the way they are combined is visible.

### A separate key for the entries

A key next to `rules`, such as `fileRules` or `overrides`, keeps `rules` an object.
The configuration then has two places for rules, and the user has to learn which one wins and how they relate.
Versions without the feature ignore the new key and check files by the wrong rules without a message.
With a list in `rules`, the order alone explains the choice.

### Rule names next to `files` in an entry

Writing rule names directly in an entry avoids `rules` inside `rules`.
`files` could then not be told apart from a rule with that name.

### An array as the whole configuration

ESLint uses an array of objects, each with optional patterns.
It changes the form of every configuration.
An object also has both rules and plugins, so without merging, a project that needs different options of one plugin has to repeat all of its rules.

### Plugins in the entries of `rules`

An entry with `files`, `rules`, and `plugins` shows everything about a file in one place.
It has the same repetition as an array for the whole configuration, and `plugins` inside `rules` does not say what it is.
Separate lists let the rules follow the kind of text and the plugin options follow the format of the file.

### A list of options for each plugin

Entries could be written in the options of one plugin, such as `"html": [{ "files": [...], "options": {...} }]`.
Other plugins would not be repeated.
However, a plugin can already receive any object as its options, and the form would differ from that of `rules`.
Repetition is small in practice, because a configuration has few plugins and a file is parsed by only one of them.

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

None.
