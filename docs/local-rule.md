---
id: local-rule
title: Using Local Rules
---

A **local rule** is a rule that lives in your repository and is not published to npm.
For example, a rule that checks the terms of your project.

textlint loads a rule as a package.
So, create the local rule as a package in your repository, and add it to the dependencies of your project.
npm, pnpm, and Yarn support [workspaces](https://docs.npmjs.com/cli/using-npm/workspaces), which link a package in the repository into `node_modules`.

The local rule is resolved in the same way as a rule installed from npm.
The rule can have its own `dependencies`, and you can publish it later without changing the rule.

## Create a local rule package

Create a directory for the rule. The following example adds `@my-project/textlint-rule-no-todo` under `rules/`.
Use a scoped name such as `@my-project/...`, so that the name does not conflict with a package on npm.

```
my-project/
├── .textlintrc.json
├── package.json
└── rules/
    └── textlint-rule-no-todo/
        ├── index.js
        └── package.json
```

`rules/textlint-rule-no-todo/package.json`:

```json
{
  "name": "@my-project/textlint-rule-no-todo",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "exports": "./index.js"
}
```

- `name` follows the [package naming conventions](./rule.md#package-naming-conventions) of a rule: `@scope/textlint-rule-<name>`
- `type: module` makes `index.js` an ES module
- `private: true` prevents publishing the package to npm by mistake

`rules/textlint-rule-no-todo/index.js`:

```js
export default function (context) {
    const { Syntax, RuleError, report, getSource, locator } = context;
    return {
        [Syntax.Str](node) {
            const text = getSource(node);
            const match = /todo:/i.exec(text);
            if (match) {
                report(
                    node,
                    new RuleError("Found TODO", {
                        padding: locator.range([match.index, match.index + match[0].length])
                    })
                );
            }
        }
    };
}
```

For details on writing a rule, see [Creating Rules](./rule.md).

## Add the local rule to your project

Add the local rule to the `devDependencies` of the root `package.json`, and install it.

### npm

Add `workspaces` to the root `package.json`:

```json
{
  "private": true,
  "workspaces": ["rules/*"],
  "devDependencies": {
    "textlint": "^16.0.0",
    "@my-project/textlint-rule-no-todo": "*"
  }
}
```

```sh
npm install
```

Yarn uses the same `workspaces` field.

### pnpm

Create `pnpm-workspace.yaml`:

```yaml
packages:
  - "rules/*"
```

Use the `workspace:` protocol in the root `package.json`:

```json
{
  "private": true,
  "devDependencies": {
    "textlint": "^16.0.0",
    "@my-project/textlint-rule-no-todo": "workspace:*"
  }
}
```

```sh
pnpm install
```

### Without workspaces

If you do not use workspaces, install the directory of the rule. npm adds it as a `file:` dependency.

```sh
npm install --save-dev ./rules/textlint-rule-no-todo
```

```json
{
  "devDependencies": {
    "@my-project/textlint-rule-no-todo": "file:rules/textlint-rule-no-todo"
  }
}
```

## Use the local rule

Use the local rule by name, in the same way as other rules.
You can omit `textlint-rule-` from the name.

`.textlintrc.json`:

```json
{
  "rules": {
    "@my-project/no-todo": true
  }
}
```

```sh
npx textlint README.md
```

You can also set the rule with the `--rule` option:

```sh
npx textlint --rule @my-project/no-todo README.md
```

## Why not a file path?

textlint does not load a rule by a file path such as `./rules/no-todo.js` in `.textlintrc`.

- A rule loaded by a file path can behave differently from the same rule installed as a package. For example, a file has no `package.json` of its own, so its dependencies and its module format (CommonJS or ES modules) depend on the project around it
- A local package uses the package resolution that textlint already uses for rules, plugins, and formatters

The same applies to a local plugin, preset, filter rule, and formatter.
Create it as a package in your repository, and use it by name.
