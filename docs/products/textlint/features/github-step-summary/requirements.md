# GitHub Actions step summary

[日本語](requirements.ja.md)

## About this document

Writers running [textlint](../../product.md) in GitHub Actions need a count of the lint findings without opening each annotation. This feature covers lint runs that select the `github` formatter.

## Acceptance criteria

### A run has a step summary file

Given a lint run with `--format github` and a path in `GITHUB_STEP_SUMMARY`, textlint appends Markdown to that file after collecting the lint results. The CLI emits annotations to the configured output destination and determines its exit status from the lint run.

- Show error, warning, info, fixable, and total counts for each rule and for all rules together.
- Show the number of clean files, files with findings, and files in the lint results. These counts reflect the results passed to the formatter, including any applicable filtering.
- Include instructions to rerun with `--fix` when the results contain a fixable finding.

### A run has no findings

Given the `github` formatter and a step summary file, a clean run still reports the file counts and zero violations.

### The summary is unavailable

Summary writes require the `github` formatter and a path in `GITHUB_STEP_SUMMARY`. If appending to a specified file fails, the CLI reports a warning on stderr and returns the lint exit status.
