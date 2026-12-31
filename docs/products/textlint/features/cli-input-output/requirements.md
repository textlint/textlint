# CLI input and output

[日本語](requirements.ja.md)

## About this document

The `textlint` command decides which text it lints, and where the result goes.
Editors and scripts pass a text to the standard input and use the output as it is, so an empty text and an empty result have to be handled like any other.
The parent Product is [textlint](../../product.md).

### Scope

- Choosing between the standard input, files, and the help message
- An empty text from the standard input
- Writing the formatted result to the standard output or to the file of `--output-file`
- An empty formatted result

### Out of scope

- What each formatter prints. An empty result is up to the formatter: `stylish` prints nothing when there is no problem, and `json` prints an array.
- Finding files from the arguments, and `.textlintignore`.
- The summary of `--profile`, which belongs to [Performance profile](../performance-profile/requirements.md).

## User stories

### Lint a text that is not in a file

As an integrator who connects an editor or a script to textlint, I want every text that I pass to the standard input to be linted so that I do not have to treat an empty document as a special case.

**Acceptance criteria:**

Scenario: When the text of the standard input is empty, the fixed result is empty

- Given: The configuration has a rule, and the standard input is empty.
- When: The integrator runs `textlint --stdin --stdin-filename a.md --fix --format fixed-result`.
- Then: The standard output is empty, and the exit status is 0.

Scenario: When the text of the standard input is empty, a machine-readable format stays readable

- Given: The configuration has a rule, and the standard input is empty.
- When: The integrator runs `textlint --stdin --stdin-filename a.md --format json`.
- Then: The standard output is a JSON array with one result for `a.md` that has no messages.

Scenario: When `--stdin-filename` is missing, an error is shown

- Given: The standard input is empty or has a text.
- When: The integrator runs `textlint --stdin`.
- Then: The standard error asks for `--stdin-filename`, the standard output is empty, and the exit status is 2.

Scenario: When there is nothing to lint, the help message is shown

- Given: No file is specified.
- When: The user runs `textlint` without `--stdin`.
- Then: The standard output has the help message, and the exit status is 0.

### Keep the result in a file

As a writer or a script that uses `--output-file`, I want the file to have the result of the last run so that I do not read the result of an earlier run by mistake.

**Acceptance criteria:**

Scenario: When the fixed text is empty, the output file becomes empty

- Given: `out.md` has a text, and the standard input is empty.
- When: The script runs `textlint --stdin --stdin-filename a.md --fix --format fixed-result --output-file out.md`.
- Then: `out.md` is empty, and the exit status is 0.

Scenario: When the problems are gone, the output file does not keep the old problems

- Given: `report.txt` has the problems of an earlier run, and the documents have no problem now.
- When: The writer runs `textlint --output-file report.txt docs/` with the `stylish` formatter.
- Then: `report.txt` is empty, and the exit status is 0.

Scenario: When the output file does not exist and the result is empty, an empty file is created

- Given: `reports/` does not exist, and the documents have no problem.
- When: The writer runs `textlint --output-file reports/textlint.txt docs/` with the `stylish` formatter.
- Then: `reports/textlint.txt` exists and is empty.

Scenario: When the output path is a directory, an error is shown

- Given: `reports` is a directory.
- When: The writer runs `textlint --output-file reports docs/`.
- Then: The standard error says that the path is a directory, and the exit status is 2.

## KPIs

None. No metric is defined for this feature.

## Functional requirements

### Choosing what to lint

**Overview:** The options and arguments decide what is linted. The content of the text does not.

**Input:** `--stdin`, `--stdin-filename`, `--help`, and file arguments.

**Output:** A run over the text or the files, or the help message.

#### Applicable conditions

| Options and arguments | What the command does |
| --- | --- |
| `--help` | Shows the help message |
| `--stdin` | Lints the text of the standard input, also when it is empty. File arguments are not linted |
| File arguments without `--stdin` | Lints the files |
| Neither | Shows the help message |

The rows are in the order of priority.
An empty text is linted with the same rules, formatter, and exit status as any other text.

#### Exceptional behavior

##### `--stdin-filename` is missing

The file type of the text is unknown, so nothing is linted. The error is shown and the exit status is 2.

### Writing the result

**Overview:** The formatted result goes to one place, unchanged.

**Input:** The string from the formatter, and `--output-file`.

**Output:** The string on the standard output, or in the file of `--output-file`.

#### Applicable conditions

Without `--output-file`, the result is written to the standard output, and an empty result writes nothing.

With `--output-file`, the file has exactly the result after the run, also when the result is empty.
Missing parent directories are created, and existing content is replaced.
The exit status is 0 when the file is written, even if a rule reported an error.

#### Exceptional behavior

##### The file can not be written

The error is shown on the standard error, and the exit status is 2.

##### There is no result

When the run ends before the formatter makes a result, for example because no rule is configured, the file of `--output-file` is not created or changed.

## Data requirements

### Required data

- **Text of the standard input:** The text to lint. It is kept in memory during the run and is not written to the file of `--stdin-filename`.
- **Formatted result:** The string from the formatter. It is kept only in the output that the user chose.

### Relationships

One run has one formatted result, which covers the text or all the files of the run.

### Personal information

None is collected.

## External service dependencies

None. The command works with the local standard streams and files.

## Security considerations

`--output-file` replaces the file that the user names. The command writes to no other file for the output.

## Open questions

None.
