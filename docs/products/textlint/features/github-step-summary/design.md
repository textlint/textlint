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

The GitHub formatter builds annotations as usual. Only when `GITHUB_STEP_SUMMARY` has a value does it make a second pass over the results to build the file counts and two Markdown tables, one for files and one for rules. This keeps aggregation off the normal path outside Actions. One synchronous append preserves earlier step output and completes before the formatter returns.

The summary follows three rules.

- Each list or table holds one kind of information. File counts, problem counts for files, and problem counts for rules are separate, so a reader does not have to work out what a number counts.
- The summary names the files with problems, because a writer acts on files. A count of clean and failing files alone does not say where to look.
- The summary stays a summary. Messages and their positions are in the annotations, and the summary does not repeat them.

## Architecture and sequence diagrams

Both callers follow the same sequence, so a single flow describes the interaction.

1. The CLI or a library passes filtered results to the GitHub formatter.
2. The formatter builds annotations and, when configured, appends the summary to the runner's file.
3. The formatter returns the annotation string to the caller. If the append failed, the string ends with a `::warning::` command, even for a clean run.

## Data model and ER diagrams

Each file result contains zero or more messages. Each message increments one severity counter for its file, one for its rule, and one for all files, using the annotation classifier. The tables label notices as Info and group missing rule IDs under `No rule`. Fixable messages also increment a separate counter.

The number of files checked is the number of results, and the number of files with problems is the number of results with messages. The file table has one row for each file with messages and ends with a Total row for all files. The total is a row of the file table because its columns mean the same as in the file rows, and a separate table for it would mix file counts and problem counts in one place. The rule table has no Total row because it would repeat the same numbers.

The formatter sorts files and rules by the number of problems in descending order, then by name. The file table shows at most 50 files. A row then states how many more files have problems, and the Total row still counts all files. GitHub Actions rejects a step summary over 1 MiB, and a row with a link takes about 250 bytes, so an unlimited table would fail at a few thousand files. When no file has messages, the summary has only the two file counts. These counters exist only for one call.

A file is shown as its path from `GITHUB_WORKSPACE`, or from the current directory when that is unset. A relative file path is taken from the current directory. When `GITHUB_SERVER_URL`, `GITHUB_REPOSITORY`, and `GITHUB_SHA` are all set and the workspace has a `.git` directory, the path links to the file at that commit. The `.git` directory shows that the repository is checked out at the root of the workspace, so the path from the workspace is the path in the repository. When the repository is checked out into a subdirectory, the path would point to another file, so the summary shows it without a link. A file outside the workspace is shown as given, without a link.

## APIs and interfaces

The synchronous `format(results)` interface still returns a string. The summary is separate from that string. When any message has a fix, the summary states how many problems can be fixed and suggests `textlint --fix`. The suggestion omits `--format github` because the GitHub formatter handles lint results only.

## External service integration

The Actions runner supplies the file path and publishes the Markdown after the step. The formatter uses Node's file system API and makes no GitHub API calls.

## Data handling

The summary contains file paths, rule IDs, and counts. Message text and positions stay in the annotations. The runner manages the summary file's lifetime.

## Authentication and authorization notes

The process needs write access to the runner's file. No GitHub token is required.

## Security considerations

Treat the destination as runner configuration. Escape Markdown metacharacters and table separators in file paths and rule IDs and flatten line breaks. Percent-encode each segment of the path in a link. Encode percent signs and line breaks in the warning message so that an error cannot start another workflow command.

## Deployment notes

None.

## Alternatives considered

### Write the summary in the CLI

The CLI knows where it writes the annotation output, but a library calling the formatter directly would miss the summary. Keeping both outputs in the formatter also lets them share severity classification.

### Write the summary asynchronously

An asynchronous append avoids blocking on file I/O. The formatter returns a string synchronously, so it could not report a later write failure in that string. A single synchronous append keeps the existing API and allows callers to receive the warning with the annotations.

### Show the totals in a line of text or in their own table

Other tools that write a step summary, such as the Vitest and Mocha reporters, state their counts in a few short lines and give details only for what failed. A table of clean and failing file counts, without the names of the files, does not tell a writer where to look.

A line such as "9 errors and 1 warning in 3 of 120 files" puts four numbers of two kinds in one sentence and is hard to scan. A table of totals with file counts as extra columns mixes problem counts and file counts in one row. Stating the file counts as a list and the totals as a row of the file table keeps each number next to numbers of the same kind.

### List every message

Listing each message with its position reads like the `stylish` formatter, but the annotations already carry that information and the summary would exceed the size limit much sooner. A full report of the messages is a different feature from a summary, and belongs to a separate output such as a file uploaded as a workflow artifact.

## Open questions

None.
