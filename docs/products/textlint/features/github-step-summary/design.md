# GitHub Actions step summary design

[日本語](design.ja.md)

## References

- [textlint product](../../product.md)
- [GitHub Actions step summary requirements](requirements.md)

## Formatter integration

The GitHub linter formatter reads `GITHUB_STEP_SUMMARY` when it formats the results. The public formatter API synchronously returns annotation text. The formatter therefore appends the summary synchronously, once per call with a destination. CLI and library callers use the same formatter.

The summary uses the same message classification as the annotations and counts files with messages. Fixable findings also count under their original severity. The report uses Markdown tables containing rule identifiers and counts. An append preserves earlier content from the step. An append failure produces a warning on stderr before the formatter returns the annotations. The summary recommends the existing `stylish` fixer formatter for applying fixes.
