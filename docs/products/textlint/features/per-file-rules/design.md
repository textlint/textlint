# Per-file configuration design

[日本語](design.ja.md)

## About this document

This design explains how textlint chooses an entry of the configuration for each file.
It implements the [per-file configuration requirements](requirements.md) of [textlint](../../product.md).

### Audience

Maintainers of the configuration loader, the kernel descriptor, and the CLI, and developers of integrations.

### Prerequisites

Familiarity with `.textlintrc` and with `loadTextlintrc` and `createLinter`.

### Outside this document

How a rule package is resolved, and how the kernel runs rules on a text.

## Implementation approach

All entries are loaded together with the configuration, and the entry for a file is chosen just before the kernel lints it.
The kernel still receives flat lists of rules, plugins, and filter rules for each text, so none of them know that they were chosen by file.

The choice happens inside `createLinter`.
Editors and the MCP server already use `loadTextlintrc` and `createLinter`, so they get the feature without a change of their own.

No code merges two entries.
The choice returns one of them as it is, which keeps the behavior explainable by reading the configuration.

## Architecture and sequence diagrams

The flow is a straight line, so a list describes it.

1. When the configuration is a list, the configuration loader checks the entries and loads the packages of each entry in the same way as an object.
2. `loadTextlintrc` puts the entries into one descriptor, and adds the built-in plugins after the plugins of every entry.
3. The CLI adds the rules and plugins of the command line for every file.
4. `createLinter` searches for files with the extensions of all plugins.
5. For each file, `createLinter` finds the first entry that matches the path and passes its rules, plugins, and filter rules to the kernel. When no entry matches, only those of the command line and the built-in plugins are left.
6. When none of the chosen plugins supports the file, `createLinter` skips it. For a text, it returns a result without messages, because a caller cannot know this from the extensions of all entries.

The kernel options of an entry are prepared once and reused, because many files share the same entry.

## Data model and ER diagrams

`TextlintKernelDescriptor` holds a list of entries.
An entry has the patterns and the rules, plugins, and filter rules for them, and the order of entries is the order in the configuration.
An object is held as it is without entries, so it follows the same path as a descriptor that an integration builds by itself.

What applies to every file, which is the command line and the built-in plugins, is held next to the entries.
A file that matches no entry uses only this part.

A preset in two entries becomes two lists of rules with different options.
The rule modules themselves are shared, because Node.js loads a module once.
Data that a rule module keeps, such as a dictionary, is therefore not loaded again for each entry.

## APIs and interfaces

### Configuration loader

The type of the configuration is an object or a list of entries.
The two are told apart by their type, so no key marks the form.
The result of loading has the entries only for a list, so callers that load an object see the same result.
For a list, the rules, plugins, and filter rules outside the entries are empty.
A developer who reads the raw configuration has to handle both forms.

The loader receives data in which YAML aliases and JavaScript variables are already expanded.
It therefore needs no code for sharing options.

An error in an entry includes its position in the list.
`loadTextlintrc` throws this error.
When an object fails to load, it returns only the built-in plugins, and the CLI then says that there are no rules, which does not tell the user what to fix.

### Kernel descriptor

The descriptor has a method that finds the first entry for a file. The entry has its own descriptor.
The caller passes a function that tests patterns, because matching paths needs Node.js and the kernel also runs in browsers.
The descriptor of an entry has no entries, like one made from an object.

`concat`, which combines the command line and the configuration, adds the rules and plugins of the command line to every entry, and keeps them for files that match no entry.
The order is the same as for an object, with the command line first.
The check for "no rules" looks at all entries.

`toKernelOptions` throws an error when the descriptor has entries.
Every entry is for certain files, so no entry is right for a caller that does not say which file it lints.
An integration that passes the descriptor to the kernel directly, without `createLinter`, chooses the descriptor for the file first.

`availableExtensions` returns the extensions of the plugins in all entries.
Editors use it to decide which files to lint, and the search for files uses it as well.

The plugins of the configuration come before the built-in ones.
The kernel uses the first plugin that supports an extension, so with the built-in ones first, options for the Markdown plugin would have no effect on `.md` files.
The order is the same for an object.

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

### Notice about files without an entry

`createLinter` knows which of the files it found match no entry, and passes them to a function that the caller gives. The CLI prints the notice after the run.
The results keep their form, because formatters and editors read them.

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
The documentation states the first version that supports a list, and shows how to share options in YAML and JavaScript. It also explains that only the first matching entry is used, because ESLint merges all matching objects of its list.

`@textlint/script-compiler`, which is in another repository and builds a configuration into a script for browsers, does not support a list. A script receives text without a path, so it cannot choose an entry. It has to report an error when the loaded configuration has entries.

## Alternatives considered

### Merge overrides into the rules

Biome, ESLint, and oxlint merge the settings that match a file, so a user writes only the difference.
In textlint, a set of rules contains presets, and a preset has options for each of its rules and its own defaults.
Replacing the options of a preset as a whole loses options that the user wrote for all files.
Merging them deeply needs a decision for every list, such as whether allowed words are added or replaced.
textlint already does not merge the options of a user with those of a preset, and the entries follow the same principle.

The cost of not merging is that shared options are written twice.
A user with many shared options can share them with YAML aliases or JavaScript variables, where the way they are combined is visible.

### Optional `files`

An entry without `files` could match every file.
In the list of ESLint, such an object holds settings shared by all files, so a reader could expect the same here.
Requiring `files` makes all entries equal, and the entry for the remaining files says so with `**/*`.
It also needs no special rule about the position of an entry without `files`.

### Require an entry for all remaining files

A list without an entry for the remaining files could be an error.
The loader cannot tell reliably from the patterns whether they cover every file, and a project that checks only some files would need an entry with no purpose.
The notice depends on the files that were found, so it appears only when a file is really left out.

### A command that checks the configuration

A command could list the files that match no entry.
A user who does not suspect a mistake does not run it, so the notice is a part of every run.
`--print-config` with a path answers the question for one file.

### An error when two entries match a file

If a file could match only one entry, the order would have no meaning.
An entry for the remaining files would then have to exclude the patterns of all other entries, and change whenever they change.

### A separate key for the entries

A key next to `rules`, such as `fileRules` or `overrides`, keeps the configuration an object.
The configuration then has two places for rules, and the user has to learn which one wins and how they relate.
Versions without the feature ignore the new key and check files by the wrong rules without a message.

### A list in `rules`

A list only in `rules` keeps the other keys as they are, and entries have `rules` inside `rules`.
Plugin options also differ by file, so `plugins` needs a place too.
With `plugins` in the entries of `rules`, the name does not say what the list is, and their relation to `plugins` outside the list needs a definition.
With a second list in `plugins`, a user who changes both for the same files writes the same patterns twice, and the two can become different by mistake.

Separate lists avoid repeating rules when only plugin options differ.
A list of whole configurations repeats them, but sharing in YAML or JavaScript solves this without another concept.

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
