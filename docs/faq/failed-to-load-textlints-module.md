---
id: failed-to-load-textlints-module
title: "Failed to load textlint's module"
---
# Failed to load textlint's module: "${packageName}" is not found.

**Target:** User

## Error messages

> Failed to load textlint's rule module: "prh" is not found.

> Failed to load textlint's preset module: "jtf-style" is not found.

> Failed to load textlint's plugin module: "html" is not found.

## Reason

`textlint` could not find the package of the rule/preset/plugin.

`textlint` looks for the package in the following order:

1. From the place where `textlint` is installed
2. From the directory of the config file, such as `.textlintrc.json`

If there is no config file, `textlint` uses the current working directory instead of the directory of the config file.
This is for the packages of `--rule`, `--preset`, and `--plugin`.

If you use `--rules-base-directory`, `textlint` looks for the package only in that directory.

## Solution A: Install `textlint` and the rule/preset/plugin in your project

We recommend installing both `textlint` and the rule/preset/plugin locally in your project.

```bash
npm install --save-dev textlint <rule-package>
npx textlint README.md
```

If you use a globally installed `textlint`, install the rule/preset/plugin in the project that has the config file.

Installing the rule/preset/plugin globally does not work with every tool.
For example, pnpm 11 and later put [each globally installed package in its own directory](https://pnpm.io/global-packages), and [the npm backend of mise](https://mise.jdx.dev/dev-tools/backends/npm.html) does the same.
A globally installed `textlint` cannot find a globally installed rule in these cases.

## Solution B: Check the rule name in `.textlintrc.json`

1. Update `textlint` and the rule/preset/plugin.
2. Check your `.textlintrc.json`'s "rules" section.

**1**: This error is caused by mismatch between `textlint` and the other(rule and preset, plugin).

**2**: This error is caused by invalid config value.

Check the rule name in `.textlintrc.json` and `package.json`

**rule**

In the following case, you have to installed `textlint-rule-foo` module via `npm install textlint-rule-foo`.
When `textlint-rule-foo` module is missing in `node_modules`, textlint throw this error.

```json
{
    "rules": {
        "foo" : true
    }
}
```

**preset**

In the following case, you have to installed `textlint-rule-preset-foo` module via `npm install textlint-rule-preset-foo`.
When `textlint-rule-preset-foo` module is missing in `node_modules`, textlint throw this error.

```json
{
    "rules": {
        "preset-foo" : true
    }
}
```

If you want to configure the rule in the preset, you can write the following config.

```json
{
    "rules": {
        "preset-foo" : {
           "<rule-name>": {
               "key": "value"
           }
        }
    }
}
```

See also [Configuring textlint](../configuring.md).
