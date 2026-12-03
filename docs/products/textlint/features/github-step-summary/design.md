# GitHub Actions step summary design

[日本語](design.ja.md)

## References

- [textlint product](../../product.md)
- [GitHub Actions step summary requirements](requirements.md)

## CLI integration

The lint command passes a list of file results to its formatter and uses the same results to choose an exit status. After successfully writing the formatter output, the CLI checks for the GitHub formatter and a step summary path. It waits for the summary to be written before exiting. The formatter returns annotation text and the CLI owns file writes.

One pass counts messages by severity and rule, and counts files with messages. Fixable findings also count under their original severity. The report uses Markdown tables containing rule identifiers and counts. A single append preserves earlier content from the step. A write failure is reported on stderr without altering the lint result.
