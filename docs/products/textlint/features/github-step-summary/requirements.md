# GitHub Actions step summary

[日本語](requirements.ja.md)

## About this document

Writers running [textlint](../../product.md) in GitHub Actions need a count of the lint findings without opening each annotation.

### Scope

The `github` linter formatter can append a Markdown summary to the runner's step summary file.

### Out of scope

GitHub workflow configuration, fix application, and CLI exit policies.

## User stories

### Review lint results in the workflow run

As a writer, I want a summary of the lint findings so I can decide which rules and files need attention.

**Acceptance criteria:**

Scenario: When the step summary file is set, the formatter appends lint counts

- Given: `GITHUB_STEP_SUMMARY` points to a writable file that already contains Markdown, and the lint results include findings and a clean file.
- When: The `github` formatter formats those results.
- Then: It appends the counts by rule and for all rules, includes the file counts, and returns the GitHub annotations.

Scenario: When the results are clean, the summary reports zero violations

- Given: The step summary file is set and the results contain a clean file.
- When: The `github` formatter formats those results.
- Then: The summary reports zero violations and one clean file. The formatter returns an empty annotation string.

Scenario: When the step summary path is unset, the formatter returns annotations

- Given: The step summary path is unset.
- When: The `github` formatter formats lint results.
- Then: It returns the annotations.

Scenario: When the append fails, the formatter reports a warning

- Given: The step summary path points to an unwritable destination.
- When: The `github` formatter formats lint results.
- Then: It returns a GitHub Actions warning after any lint annotations.

### Apply available fixes

As a writer, I want the summary to identify the options for applying fixes so I can correct the findings locally.

**Acceptance criteria:**

Scenario: When a finding offers a fix, the summary names a working fix command

- Given: The `github` formatter receives a fixable result and writes to a step summary file.
- When: A writer reads the summary.
- Then: It directs them to run textlint with `--fix --format stylish`.

## KPIs

### Summary accuracy

- **Current value:** The released GitHub formatter produces annotations.
- **Target value:** Each acceptance fixture's summary counts match its lint results.
- **Measurement method:** Compare the reported counts with the fixture's messages and files.
- **Measurement period:** During formatter regression tests.

## Functional requirements

### Report a GitHub Actions step summary

**Overview:** Append the summary on each invocation of the GitHub formatter when the destination is set.

**Input:** The formatter's lint results and the path supplied in `GITHUB_STEP_SUMMARY`.

**Output:** GitHub annotations and a Markdown summary containing rule and file counts.

#### Applicable conditions

Report error, warning, info, fixable, and total counts per rule and overall. Count files with findings and clean files from the results that reach the formatter, including any lint filters.

#### Exceptional behavior

If the append fails, include a GitHub Actions warning in the formatter output even when there are no findings. Preserve any lint annotations.

## Data requirements

### Required data

- **Lint results:** The returned files and messages, including rule identifiers, severity, and whether a message has a fix.
- **Step summary path:** The destination supplied in `GITHUB_STEP_SUMMARY`.

### Relationships

A file can have several messages. Each message contributes to its severity and rule counts and can also contribute to the fixable count.

### Personal information

The summary contains rule identifiers and aggregate counts.

## External service dependencies

- **GitHub Actions**
  - **Related user stories:** Review lint results in the workflow run.
  - **Reason for dependency:** The runner displays the Markdown step summary in the workflow run.
  - **Contractual and usage decisions:** Uses the runner's regular step summary file.

## Security considerations

Use the supplied destination and treat rule identifiers as text in the summary table.

## Open questions

None.
