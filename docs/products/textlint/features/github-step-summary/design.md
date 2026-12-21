# GitHub Actions step summary design

[日本語](design.ja.md)

## About this document

This design explains how the GitHub formatter implements the [step summary requirements](requirements.md) for [textlint](../../product.md) CLI and library callers.

### Audience

Maintainers of the GitHub formatter and its callers.

### Prerequisites

Familiarity with textlint results and GitHub Actions annotations.

### Outside this document

Workflow setup, lint exit codes, and applying fixes.

## Implementation approach

The GitHub formatter builds annotations as usual. Only when `GITHUB_STEP_SUMMARY` has a value does it make a second pass over the results to build two Markdown tables. This keeps aggregation off the normal path outside Actions. One synchronous append preserves earlier step output and completes before the formatter returns.

## Architecture and sequence diagrams

Both callers follow the same sequence, so a single flow describes the interaction.

1. The CLI or a library passes filtered results to the GitHub formatter.
2. The formatter builds annotations and, when configured, appends the summary to the runner's file.
3. The formatter returns the annotation string to the caller. If the append failed, the string ends with a `::warning::` command, even for a clean run.

## Data model and ER diagrams

Each file result contains zero or more messages. Each message increments one severity counter for its rule and one for all rules, using the annotation classifier. The table labels notices as Info and groups missing rule IDs under `No rule`. Fixable messages also increment a separate counter without increasing the total twice.

The formatter sorts rows by rule ID. It counts files with messages once per result and subtracts that count from the number of results to get the clean count. These counters exist only for one call.

## APIs and interfaces

The synchronous `format(results)` interface still returns a string. The summary is separate from that string. When any message has a fix, the summary suggests `--fix --format stylish` because the GitHub formatter handles lint results only.

## External service integration

The Actions runner supplies the file path and publishes the Markdown after the step. The formatter uses Node's file system API and makes no GitHub API calls.

## Data handling

The summary contains rule IDs and counts. File paths and message text stay in the annotations. The runner manages the summary file's lifetime.

## Authentication and authorization notes

The process needs write access to the runner's file. No GitHub token is required.

## Security considerations

Treat the destination as runner configuration. Escape Markdown metacharacters and table separators in rule IDs and flatten line breaks. Encode percent signs and line breaks in the warning message so that an error cannot start another workflow command.

## Deployment notes

None.

## Alternatives considered

### Write the summary in the CLI

The CLI knows where it writes the annotation output, but a library calling the formatter directly would miss the summary. Keeping both outputs in the formatter also lets them share severity classification.

### Write the summary asynchronously

An asynchronous append avoids blocking on file I/O. The formatter returns a string synchronously, so it could not report a later write failure in that string. A single synchronous append keeps the existing API and allows callers to receive the warning with the annotations.

## Open questions

None.
