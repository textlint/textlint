# GitHub Actions step summary

[日本語](requirements.ja.md)

## About this document

Writers running [textlint](../../product.md) in GitHub Actions need to see which files and rules have lint findings without opening each annotation.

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
- Then: It appends the number of files checked and of files with findings, the counts for each file with findings and their total, and the counts for each rule. It returns the GitHub annotations.

Scenario: When the results are clean, the summary reports zero violations

- Given: The step summary file is set and the results contain a clean file.
- When: The `github` formatter formats those results.
- Then: The summary reports one file checked and zero files with findings, without the file and rule tables. The formatter returns an empty annotation string.

Scenario: When the workflow run identifies the repository and the commit, file names link to the files

- Given: The step summary file is set, GitHub Actions provides the server URL, the repository, the commit, and the workspace, the repository is checked out at the root of the workspace, and a file with findings is inside the workspace.
- When: The `github` formatter formats those results.
- Then: The file is shown as its path from the root of the repository and links to that file at the commit of the workflow run.

Scenario: When more than 50 files have findings, the summary lists 50 files and counts the rest

- Given: The step summary file is set and 52 files have findings.
- When: The `github` formatter formats those results.
- Then: The summary lists the 50 files with the most findings, shows the other 2 files as a count, and reports the total of all 52 files.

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
- Then: It reports how many findings can be fixed and directs them to run `textlint --fix`.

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

**Output:** GitHub annotations and a Markdown summary containing the number of files, the counts for each file with findings, and the counts for each rule.

#### Applicable conditions

Report the number of files checked and of files with findings from the results that reach the formatter, including any lint filters. Report error, warning, info, and fixable counts for each file with findings, for all files, and for each rule. List files and rules with the most findings first. List at most 50 files and show the rest as a count, so that the summary stays within the size GitHub Actions accepts for a step. When there are no findings, report only the number of files.

#### Exceptional behavior

If the append fails, include a GitHub Actions warning in the formatter output even when there are no findings. Preserve any lint annotations.

## Data requirements

### Required data

- **Lint results:** The returned files and messages, including file paths, rule identifiers, severity, and whether a message has a fix.
- **Workflow run:** The server URL, repository, commit, and workspace that GitHub Actions provides, used to link file names.
- **Step summary path:** The destination supplied in `GITHUB_STEP_SUMMARY`.

### Relationships

A file can have several messages. Each message contributes to the severity counts of its file and of its rule and can also contribute to their fixable counts.

### Personal information

The summary contains file paths, rule identifiers, and aggregate counts.

## External service dependencies

- **GitHub Actions**
  - **Related user stories:** Review lint results in the workflow run.
  - **Reason for dependency:** The runner displays the Markdown step summary in the workflow run.
  - **Contractual and usage decisions:** Uses the runner's regular step summary file.

## Security considerations

Use the supplied destination and treat file paths and rule identifiers as text in the summary tables.

## Open questions

None.
