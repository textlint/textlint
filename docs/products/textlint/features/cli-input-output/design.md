# CLI input and output design

[日本語](design.ja.md)

## About this document

This design explains how the CLI of [textlint](../../product.md) meets the [CLI input and output requirements](requirements.md).

### Audience

Maintainers of the CLI.

### Prerequisites

Familiarity with the options of the CLI and with formatters.

### Outside this document

Linting, fixing, and the content that a formatter returns.

## Implementation approach

"Not given" and "empty" are different states, and the CLI keeps them apart at both ends of a run.
At the input, the presence of a text decides if the run is over the standard input. At the output, the presence of `--output-file` decides where the result goes.
Neither decision looks at the length of the string.

## Architecture and sequence diagrams

The flow is a single line, so a list describes it.

1. The executable reads the standard input to its end when `--stdin` is specified, and passes the text to the CLI. Without `--stdin`, it passes no text.
2. The CLI shows the help message when `--help` is specified, or when there is neither a text nor a file argument. A given text wins over file arguments.
3. The linter returns the results, and the formatter turns them into one string.
4. The string is written to the file when `--output-file` is specified, and to the standard output otherwise. Only the standard output skips an empty string, because writing nothing has the same effect there.

## Data model and ER diagrams

The text is a string or `undefined`. `undefined` means that the standard input was not requested, and an empty string is a text.
The formatted result is always a string.

## APIs and interfaces

`cli.execute(args, text)` takes the text as an optional argument. A caller that omits it lints the files of `args`, and a caller that passes an empty string lints an empty text.
It returns a Promise of the exit status, and rejects when the text has no `--stdin-filename`. The executable shows the rejection on the standard error and exits with 2.

## External service integration

None.

## Data handling

The text and the result stay in memory during the run. The only file written for the output is the one of `--output-file`.

## Authentication and authorization notes

None. The command uses the permissions of the user who runs it.

## Security considerations

None beyond the requirements.

## Deployment notes

None.

## Alternatives considered

### Suppress the help message only for `--fix` and `fixed-result`

This protects a script that writes the fixed text back. The other formats would still print the help message for an empty text, which a JSON or XML parser can not read, and the choice of input would depend on the output format.

### Skip the output file when the result is empty

No empty report file is created for documents without a problem. An existing file would keep the result of an earlier run, and a script could not tell it from a new one. ESLint also [writes the file when the output is empty](https://github.com/eslint/eslint/issues/17660).

## Open questions

None.
