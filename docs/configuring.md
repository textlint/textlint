---
id: configuring
title: Configuring textlint
---

## Configuration Files

You can use following file as configuration file:

- `.textlintrc` – try parse it as JSON, YAML or JS
- `.textlintrc.js` – parse it as JavaScript
- `.textlintrc.json` – parse it as JSON (with comment support)
- `.textlintrc.yml` – parse it as YAML
- `.textlintrc.yaml` – parse it as YAML

`.textlintrc` is a config file which is loaded as JSON, YAML or JS via [azu/rc-config-loader](https://github.com/azu/rc-config-loader).

**Note:** JSON configuration files (`.textlintrc.json` and `.textlintrc` with JSON format) support JavaScript-style comments (`//`) for better documentation of your configuration.

You can put the config of rules into `.textlintrc`

Or a `textlint` field in the `package.json` can be used.

## Rule

A **rule** provide linting/fixing function.

### Usage of rule

Add rule name to `rules` field.

```json
{
  "rules": {
    "no-todo": true
  }
}
```

You can also add comments to your configuration:

```json
{
  // Enable rules for checking text quality
  "rules": {
    "no-todo": true,  // Disallow TODO comments in text
    "max-comma": {
      "max": 3  // Maximum commas allowed in a sentence
    }
  }
}
```

### Enable/Disable rule

```json
{
  "rules": {
    "no-todo": true,
    "very-nice-rule": false
  }
}
```

- `true` means that enable `"no-todo"` rule
- `false` means that disable `"very-nice-rule"` rule

### Rule's options

Each rule's options can accept a `object`.

```json
{
  "rules": {
    "no-todo": true,
    "very-nice-rule": {
        "key": "value"
    }
  }
}
```

It means that

- enable `"no-todo"` rule
- enable `"very-nice-rule"` rule and pass `{ "key" : "value" }` to the rule

For rules creator:

```
// "very-nice-rule"
export default function rule(content, config){
    console.log(config);
    /* { "key" : "value" } */
}
```

### Rule name

```json
{
  "rules": {
    "<name>": true
  }
}
```

The rule `<name>` can be accept following patterns:

- `textlint-rule-<name>`
- `<name>`
- `@scope/textlint-rule-<name>`
- `@scope/<name>`

For example, following configs express the same thing.

```json
{
  "rules": {
    "cool": true
  }
}
```

is equal to

```json
{
  "rules": {
    "textlint-rule-cool": true
  }
}
```

### Local rules

If you want to use a rule that is not published to npm, create the rule as a package in your repository.
See [Using Local Rules](./local-rule.md).

### Severity config of rules

- `severity`: `"<warning|error|info>"` - Default: "error"
  - `warning`: Warning (yellow) is not exit with error (exit status is `0`)
  - `error`: Error (red) is exit with error (exit status is `1`)
  - `info`: Informational (green) is not exit with error (exit status is `0`) (available since [v15.1.0](https://github.com/textlint/textlint/releases/tag/v15.1.0))
    - This is particularly useful for AI-assisted writing rules, such as those in [textlint-ja/textlint-rule-preset-ai-writing](https://github.com/textlint-ja/textlint-rule-preset-ai-writing), which provides LLM-oriented rules for guidelines.

For example, consider the following configuration:

```json
{
  "rules": {
    "no-todo": {
        "severity" : "warning"
     }
  }
}
```

It means that

- enable "no-todo" rule
- found thing match the rule and show warning message (exit status is `0`)

**Summary**

Can use the following format:

```
{
  "rules": {
    "<rule-name>": true || false || object
  }
}
```

:information_source: Examples

- [examples/config-file](https://github.com/textlint/textlint/tree/master/examples/config-file)
- [examples/config-in-package-json](https://github.com/textlint/textlint/tree/master/examples/config-in-package-json)

## Rule-preset

Rule-preset is a collection of rules.

The way of configuration is same with textlint-rule.

```json
{
  "rules": {
    "preset-example": true
  }
}
```

To configure a rule in the preset, nest it under the preset name.
For example, textlint reports the `foo` rule of `textlint-rule-preset-example` as `example/foo`.
The following config disables it:

```json
{
  "rules": {
    "preset-example": {
      "foo": false
    }
  }
}
```

## Filter rule

Filter rule provide filtering error by linting rule.

For example, [textlint-filter-rule-comments](https://github.com/textlint/textlint-filter-rule-comments) provide filtering function by using comments.

```
<!-- textlint-disable -->

Disables all rules between comments

<!-- textlint-enable -->`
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

One more example, `very-nice-rule` is useful, but you want to ignore some reported error in your text.
`very-nice-rule` also check the `BlockQuote` text, but you want to ignore the `BlockQuote` text.
[textlint-filter-rule-node-types](https://github.com/textlint/textlint-filter-rule-node-types) rule resolve the issue.

```json
{
  "filters": {
    "node-types": {
      "nodeTypes": ["BlockQuote"]
    }
  },
  "rules": {
    "very-nice-rule": true
  }
}
```

:information_source: See [examples/filter](https://github.com/textlint/textlint/tree/master/examples/filter)

## Plugin

textlint can treat markdown and text file by default.

textlint support other file format by plugin.
If more than one plugin in your config supports the same file extension, textlint uses the one that is written first.

- Other plugin
    - see [Processor Plugin list](https://github.com/textlint/textlint/wiki/Collection-of-textlint-rule#processor-plugin-list).
- How to create a plugin:
    - see [Plugin document](./plugin.md)

### Plugin option

textlint's built-in plugins are text and markdown.

- [`@textlint/textlint-plugin-text`](https://github.com/textlint/textlint/tree/master/packages/@textlint/textlint-plugin-text)
- [`@textlint/textlint-plugin-markdown`](https://github.com/textlint/textlint/tree/master/packages/@textlint/textlint-plugin-markdown)

These plugin support custom "extensions" options.

For example, if you want to treat `.hown` as markdown, put following config to `.textlintrc.json`

```json5
{
    "plugins": {
        "@textlint/markdown": {
            "extensions": [".hown"]
        }
    }
}
```

The plugins in your config take precedence over the built-in plugins.
If a plugin in your config supports `.md` or `.txt`, textlint uses it, with its options, for these files.

## Different config for different files

By default, a config is for every file.
To use different rules, plugin options, and filter rules for different files, write the config as a list.
Each entry has the same properties as a config, and `files`, a list of glob patterns.

```json
[
  {
    "files": ["api/**/*.md"],
    "rules": {
      "no-todo": true
    }
  },
  {
    "files": ["**/*"],
    "plugins": {
      "@textlint/markdown": {
        "extensions": [".custom"]
      }
    },
    "rules": {
      "no-todo": true,
      "max-comma": { "max": 3 }
    }
  }
]
```

- textlint uses **only the first entry** that matches a file, so write a specific entry before a general one
    - Entries are not merged. This is different from the config of ESLint, which merges all matching objects
    - `rules`, `plugins`, and `filters` that an entry does not have are empty for its files
- `files` is required in every entry. Use `"files": ["**/*"]` in the last entry for all remaining files
- Patterns are relative to the directory of the config file, and the separator is `/` on every operating system
    - They match files and directories whose names start with a dot
    - A pattern that starts with `!` does not exclude files. Write another entry before it instead
- An entry without `rules` turns off the rules for its files
- Rules and plugins of the command line, such as `--rule`, are added for every file

If a file matches no entry, no rule in the config checks it, and textlint prints a notice with its path to the standard error output.

To see which config is used for a file, pass the file to `--print-config`.

```sh
textlint --print-config api/index.md
```

### Share options between entries

JSON has no way to share options, so write them in each entry.
To write them only once, use anchors and aliases of YAML, or variables of JavaScript.

```yaml
# .textlintrc.yml
- files: ["api/**/*.md"]
  rules: &rules
    no-todo: true
- files: ["**/*"]
  rules:
    <<: *rules
    max-comma: { max: 3 }
```

```js
// .textlintrc.js
const rules = { "no-todo": true };
module.exports = [
    { files: ["api/**/*.md"], rules },
    { files: ["**/*"], rules: { ...rules, "max-comma": { max: 3 } } }
];
```

Versions of textlint that do not support a list report that there are no rules.

## Sharable Configuration

textlint support module of configuration.

- [ ] Not support `config` in `.textlintrc.json` yet. See https://github.com/textlint/textlint/issues/210

Specify config module via `--config` command line option.

```
textlint --config <config-module-name>
textlint --config textlint-config-<name>
textlint --config @<scope>/<config-module-name>
```

## Overview

![rule-preset-plugin](assets/rule-preset-plugin.png)
