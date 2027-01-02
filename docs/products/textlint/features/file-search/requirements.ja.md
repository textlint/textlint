# ファイルの検索

[English](requirements.md)

## このドキュメントについて

ファイルの検索は、利用者が textlint に渡したファイルのパス、ディレクトリのパス、glob パターンを、Lint するファイルの一覧に変え、利用者が無視するファイルを除く。
CLI（`textlint`）、MCP サーバー、`createLinter()`（`lintFiles()`、`fixFiles()`、`scanFilePath()`）が使う。
親の Product は [textlint](../../product.ja.md) である。

### スコープ

- ファイルのパス、ディレクトリのパス、glob パターンが何を選ぶか
- 無視ファイル：`.textlintignore`、`.gitignore`、`--ignore-path` のファイル
- 検索しないディレクトリ
- ドットファイルとシンボリックリンク
- ファイルが見つからないときの振る舞い

### スコープ外

- プラグインが処理できるファイル（拡張子）。プラグインが決め、ファイルの検索はディレクトリを展開するためだけに拡張子を使う。
- ファイルの一部を無視すること。`textlint-filter-rule-comments` のようなフィルタールールが行う。
- テキストを受け取り、ファイルを検索しない `lintText()` と `fixText()`。
- `.git/info/exclude` と Git のグローバルな無視ファイル。textlint は読まない。

## ユーザーストーリー

### プロジェクトのファイルを 1 つのコマンドで Lint する

textlint の利用者として、ディレクトリと glob パターンを渡したい。プロジェクトのファイルのうち、プラグインが処理できるものを textlint が Lint するようにするためである。

**受け入れ条件：**

シナリオ：ディレクトリを渡したとき、textlint はその中のプラグインの拡張子のファイルを Lint する

- Given: `docs/` に `a.md`、`sub/b.md`、`.github/c.md`、`image.png` があり、Markdown プラグインが有効である
- When: 利用者が `textlint docs` を実行する
- Then: textlint は `a.md`、`sub/b.md`、`.github/c.md` を Lint し、`image.png` を Lint しない

シナリオ：glob パターンを渡したとき、textlint はドットファイルを含めて一致するファイルを Lint する

- Given: プロジェクトに `README.md` と `.github/PULL_REQUEST_TEMPLATE.md` がある
- When: 利用者が `textlint "**/*.md"` を実行する
- Then: textlint は両方のファイルを Lint する

シナリオ：textlint は `.git` と `node_modules` を検索しない

- Given: プロジェクトに `node_modules/pkg/README.md` と `docs/a.md` がある
- When: 利用者が `textlint "**/*.md"` を実行する
- Then: textlint は `docs/a.md` だけを Lint する

シナリオ：何も一致しないとき、textlint はエラーを報告する

- Given: プロジェクトに `.txt` ファイルがない
- When: 利用者が `textlint "**/*.txt"` を実行する
- Then: textlint は終了ステータス 2 で終わり、対象のファイルが見つからないことを示す

### 知っている形式でファイルを無視する

textlint の利用者として、`.textlintignore` を `.gitignore` と同じように書きたい。別の形式を覚えずにファイルを無視できるようにするためである。

**受け入れ条件：**

シナリオ：`.textlintignore` の行は `.gitignore` の意味を持つ

- Given: `.textlintignore` に `docs`、`*.draft.md`、`!keep.draft.md` があり、プロジェクトに `docs/a.md`、`sub/docs/b.md`、`sub/x.draft.md`、`sub/keep.draft.md`、`c.md` がある
- When: 利用者が `textlint "**/*.md"` を実行する
- Then: textlint は `sub/keep.draft.md` と `c.md` だけを Lint する

シナリオ：サブディレクトリの `.textlintignore` はそのディレクトリのファイルを無視する

- Given: `sub/.textlintignore` に `b.md` があり、プロジェクトに `sub/b.md` と `other/b.md` がある
- When: 利用者がルートディレクトリで `textlint .` を実行する
- Then: textlint は `other/b.md` を Lint し、`sub/b.md` を Lint しない

シナリオ：無視されるファイルは、パスを渡しても Lint しない

- Given: `.textlintignore` に `ignored.md` がある
- When: 利用者が `textlint ignored.md` を実行する
- Then: textlint はファイルを Lint せず、終了ステータス 0 で終わる

シナリオ：`--ignore-path` を渡したとき、textlint は `.textlintignore` の代わりにそのファイルを読む

- Given: `custom-ignore` に `a.md` があり、`sub/.textlintignore` に `b.md` がある
- When: 利用者が `textlint --ignore-path custom-ignore .` を実行する
- Then: textlint は `a.md` を Lint せず、`sub/b.md` を Lint する

シナリオ：`--ignore-path` のファイルが存在しないとき、textlint は何も無視しない

- Given: `missing-ignore` が存在しない
- When: 利用者が `textlint --ignore-path missing-ignore .` を実行する
- Then: textlint は無視ファイルを渡さなかったときと同じようにファイルを Lint する

シナリオ：`--no-ignore` は無視ファイルが無視するファイルを Lint する

- Given: `.textlintignore` に `ignored.md` があり、`.gitignore` に `dist/` がある
- When: 利用者が `textlint --no-ignore ignored.md dist/a.md` を実行する
- Then: textlint は両方のファイルを Lint する

### Git が無視するファイルを除く

textlint の利用者として、生成した文書のような `.gitignore` が無視するファイルを textlint に除いてほしい。`.textlintignore` に同じことを書かないで済むようにするためである。

**受け入れ条件：**

シナリオ：textlint は `.gitignore` が無視するファイルを Lint しない

- Given: `.gitignore` に `dist/` があり、プロジェクトに `dist/a.md` と `docs/b.md` がある
- When: 利用者が `textlint "**/*.md"` を実行する
- Then: textlint は `docs/b.md` だけを Lint する

シナリオ：`--no-gitignore` は `.gitignore` が無視するファイルを Lint する

- Given: `.gitignore` に `dist/` があり、プロジェクトに `dist/a.md` がある
- When: 利用者が `textlint --no-gitignore "dist/**/*.md"` を実行する
- Then: textlint は `dist/a.md` を Lint する

シナリオ：`.textlintignore` は `.gitignore` が無視するファイルを再び含めない

- Given: `.gitignore` に `dist/` があり、`.textlintignore` に `!dist/a.md` がある
- When: 利用者が `textlint "**/*.md"` を実行する
- Then: textlint は `dist/a.md` を Lint しない

シナリオ：`--ignore-path` があっても `.gitignore` を読む

- Given: `.gitignore` に `dist/` があり、`custom-ignore` が存在する
- When: 利用者が `textlint --ignore-path custom-ignore "**/*.md"` を実行する
- Then: textlint は `dist/` の中のファイルを Lint しない

### プログラムからファイルが無視されるかを調べる

エディターとの連携の作者として、ファイルが無視されるかを知りたい。CLI が Lint するときだけ、開いているファイルのテキストを Lint するためである。

**受け入れ条件：**

シナリオ：`scanFilePath()` はファイルが無視されるかを示す

- Given: `createLinter({ descriptor, ignoreFileNames: [".textlintignore"] })` で、`sub/.textlintignore` に `b.md` がある
- When: プログラムが `linter.scanFilePath("sub/b.md")` を呼ぶ
- Then: ステータスは `ignored` である

シナリオ：`createLinter()` はデフォルトでは無視ファイルを読まない

- Given: `createLinter({ descriptor })` で、`.textlintignore` に `a.md` がある
- When: プログラムが `linter.scanFilePath("a.md")` を呼ぶ
- Then: ステータスは `ok` である

## KPI

### 検索の時間

- **現在の値：** walker では未計測。glob 13 は、20,000 個の Markdown ファイルと `node_modules` の 10,000 個のファイルで `**/*.md` に 173 ms かかった（#2252 で計測）。
- **目標値：** 同じファイルで glob 13 より遅くない
- **計測方法：** `textlint --profile` の `search-files` フェーズと `pnpm run compare`
- **計測期間：** ファイルの検索を変更したとき

## 機能要件

### ファイルを選ぶ

**概要：** textlint は各引数を、それが選ぶファイルに変え、結果をまとめる。

**入力：** ファイルのパス、ディレクトリのパス、glob パターン、カレントディレクトリ、プラグインの拡張子

**出力：** ファイルの絶対パス。プラットフォームの形式で返す

#### 適用する条件

##### パス

存在するファイルのパスは、そのファイルを選ぶ。
存在するディレクトリのパスは、その中とサブディレクトリにある、プラグインの拡張子のいずれかを持つファイルを選ぶ。
名前に `(`、`[`、`{` のような glob の文字があっても、パスはパスとして読む。
カレントディレクトリの外のパスも渡せ、無視ファイルはそのパスに適用しない。

##### glob パターン

存在するパスではない引数は、カレントディレクトリからの glob パターンである。
構文は Node.js の `path.matchesGlob()` の構文で、`*`、`**`、`?` は `.` で始まる名前にも一致する。
どのプラットフォームでも、大文字と小文字を区別して照合する。
`\` はパスの区切りであり、エスケープの文字ではない。

##### 検索しないディレクトリ

どの深さの `.git` と `node_modules` ディレクトリも検索せず、その中のファイルを選ばない。

##### シンボリックリンク

シンボリックリンクは、ディレクトリの中で見つけたときも、パスを渡したときも、たどらず、選ばない。

#### 例外ケースでの振る舞い

##### ファイルが見つからない

どの引数もファイルを選ばず、無視ファイルやシンボリックリンクであることだけで除いたファイルもないとき、textlint は対象のファイルが見つからないことを報告する（CLI では終了ステータス 2）。

##### すべてのファイルが無視される

引数がファイルを選び、そのすべてが無視されるかシンボリックリンクであるとき、textlint はファイルを Lint せず、これはエラーではない。

### 無視ファイル

**概要：** textlint は無視のルールが無視するファイルを除く。

**入力：** `.gitignore` ファイルと、`.textlintignore` ファイルまたは `--ignore-path` のファイル（`ignoreFilePath`）

**出力：** 選んだファイルから無視するファイルを除いたもの

#### 適用する条件

##### 形式

無視ファイルは Git の `.gitignore` の形式を持つ：コメント、空行、ファイルを再び含める `!`、ディレクトリを表す末尾の `/`、`*`、`?`、`[...]`、`**`、`\` によるエスケープ。
先頭か途中に `/` がある行は、そのファイルのディレクトリから照合する。
無視されるディレクトリの中のファイルは無視され、`!` で再び含めることはできない。

##### `.textlintignore` ファイル

`--ignore-path` がないとき、CLI と MCP サーバーはカレントディレクトリとそのサブディレクトリにある `.textlintignore` ファイルを読む。
ファイルのルールはそのディレクトリ以下に適用され、深いファイルのルールが強い。
カレントディレクトリより上の `.textlintignore` ファイルは読まない。
`createLinter()` は `ignoreFileNames` に `.textlintignore` があるときに読み、デフォルトでは無視ファイルを読まない。

##### `--ignore-path`

`--ignore-path` があるとき、textlint は `.textlintignore` ファイルの代わりにそのファイルだけを読み、そのルールをカレントディレクトリから照合する。

##### `.gitignore` ファイル

`--no-gitignore` がない限り、CLI と MCP サーバーはカレントディレクトリとそのサブディレクトリにある `.gitignore` ファイルを読む。`--ignore-path` があるときも読む。
`.textlintignore` ファイルと同じ方法で読み、カレントディレクトリより上の `.gitignore` ファイルは読まない。
`.gitignore` とほかの無視ファイルはそれぞれ独立に判定する。どれかが無視するファイルは無視され、1 つのファイルの `!` は、ほかのファイルが無視するファイルを再び含めない。
`createLinter()` は `ignoreFileNames` に `.gitignore` があるときに読む。

##### `--no-ignore`

`--no-ignore` があるとき、CLI と MCP サーバーは無視ファイルを読まない：`.gitignore`、`.textlintignore`、`--ignore-path` のファイル。`.git` と `node_modules` は引き続き検索しない。

#### 例外ケースでの振る舞い

##### `--ignore-path` のファイルが存在しない

textlint は何も無視せず、ファイルを Lint する。

##### `--ignore-path` のファイルを読めない

textlint はそのファイルを示すエラーで止まる。

## データ要件

### 必要なデータ

- **引数：** 利用者が渡すファイルのパス、ディレクトリのパス、glob パターン
- **無視のルール：** 無視ファイルの行。textlint は 1 回の実行のために読み、何も保存しない。

### データ間の関係

プラグインの拡張子が、ディレクトリのパスが選ぶファイルを決める。

### 個人情報

なし。ファイルの検索は、ファイルとディレクトリの名前と、無視ファイルの行を読む。

## 依存する外部サービス

なし。ファイルの検索はローカルのファイルシステムだけを読む。

## セキュリティ上の留意事項

ファイルの検索は、引数が選ぶもの以外のファイルを読んではならない。シンボリックリンクをたどらないので、リンクによって textlint にプロジェクトの外のディレクトリを読ませることはできない。
利用者が渡した glob パターンによって、検索の時間がパスの長さに対して指数的に増えてはならない。

## 未決事項

なし。
