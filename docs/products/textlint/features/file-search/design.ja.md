# ファイルの検索の設計

[English](design.md)

## このドキュメントについて

このドキュメントは [textlint](../../product.ja.md) の [ファイルの検索](requirements.ja.md) を設計する。textlint が引数をパターンに変える方法、`@secretlint/walker` でファイルシステムを走査する方法、「すべてのファイルが無視される」と「ファイルが見つからない」を区別する方法を扱う。

### 対象読者

textlint がファイルを探す方法や無視ファイルを読む方法を変更する人とエージェント。

### 前提知識

- [`@secretlint/walker` の README](https://github.com/secretlint/secretlint/tree/main/packages/@secretlint/walker)：`patterns` の glob の構文、`ignoreRules` と `ignoreFileNames` の `.gitignore` の意味、ドットファイルとシンボリックリンクのオプション
- `packages/textlint/src/createLinter.ts` の `createLinter()`。`lintFiles()`、`fixFiles()`、`scanFilePath()` からファイルの検索を呼ぶ

### このドキュメントで扱わないこと

- プラグインの拡張子を集める方法。設定のディスクリプター（`availableExtensions`）が持つ。

## 実装方針

ファイルの検索は `packages/textlint/src/util/find-util.ts` である。3 つの段階を持つ。

1. `pathsToGlobPatterns()` は、存在するディレクトリである引数を、プラグインの拡張子を使って `dir/**/*.{ext,...}` に変える（`path-to-glob-pattern`）。ほかの引数はそのまま残す。
2. `searchFiles()` は、パターンと無視のルールを渡して `@secretlint/walker` の `walk()` を呼び、見つかったファイルを返す。
3. 走査でファイルが見つからないとき、`searchFiles()` は無視ファイルなしでもう一度走査し、「すべてのファイルが無視される」と「ファイルが見つからない」を区別する。

ファイルの検索の後、`separateByAvailability()` はどのプラグインも処理しない拡張子のファイルを除く。`src/*` のような glob パターンはそれらを選ぶことがあるからである。

walker は次のオプションで使う。

| オプション | 値 | 理由 |
| --- | --- | --- |
| `patterns` | 段階 1 の出力 | walker は存在するパスをパスとして、ほかの要素を glob パターンとして読む |
| `dot` | `true` | textlint は `.github/*.md` のようなドットファイルを常に選んできた |
| `followSymlinks` | `false` | リンクによってプロジェクトの外を読まないため、また親ディレクトリへのリンクで木を再び列挙しないため |
| `ignoreRules` | `[["**/.git", "**/node_modules"], <ignoreFilePath の行>]` | `.git` と `node_modules` は枝刈りされ、walker はそれらを読まない。`ignoreFilePath` のファイルは `cwd` から照合する |
| `ignoreFileNames` | オプションの `ignoreFileNames` | CLI は `--no-gitignore` がない限り `.gitignore` を、`--ignore-path` がない限り `.textlintignore` を渡す。walker は名前ごとに独立に判定するので、`.textlintignore` の `!` は `.gitignore` が無視するものを再び含めない |
| `ignoreCase` | `false`（デフォルト） | 大文字と小文字を区別するファイルシステムでの Git と同じ |

walker は `/` で区切った絶対パスを返す。Windows では `searchFiles()` が `path.normalize()` で変換するので、結果はこれまでどおりプラットフォームの形式を持つ。

`@secretlint/walker` は ES モジュールで、`textlint` は CommonJS としてビルドされる。`searchFiles()` は `import()` で一度読み込み、モジュールを保持する。

## アーキテクチャ・シーケンス図

```mermaid
sequenceDiagram
    participant CLI as cli.ts
    participant Linter as createLinter
    participant Find as find-util
    participant Walker as @secretlint/walker
    CLI->>Linter: ignoreFileNames [".gitignore", ".textlintignore"]、または ignoreFilePath (--ignore-path) と [".gitignore"]
    Linter->>Find: pathsToGlobPatterns(args, extensions)
    Linter->>Find: searchFiles(patterns, { cwd, ignoreFilePath, ignoreFileNames })
    Find->>Find: ignoreFilePath のファイルを読む
    Find->>Walker: walk({ patterns, ignoreRules, ignoreFileNames, dot, followSymlinks: false })
    Walker-->>Find: ファイル
    alt ファイルがない
        Find->>Walker: walk({ patterns, ignoreRules: [.git, node_modules], listSymlinks: true })
        Walker-->>Find: 無視ファイルなしのファイル
    end
    Find-->>Linter: { ok, items } または SearchFilesNoTargetFileError
```

## データモデル・ER 図

`SearchFilesOptions`：

| フィールド | 型 | 意味 |
| --- | --- | --- |
| `cwd` | `string` | 相対パス、glob パターン、`ignoreFilePath` のルールを照合する起点のディレクトリ |
| `ignoreFilePath` | `string \| undefined` | 1 つの無視ファイルのパス |
| `ignoreFileNames` | `string[] \| undefined` | `cwd` とそのサブディレクトリで読む無視ファイルの名前 |

`SearchFilesResult` は `{ ok: true, items: string[] }` または `{ ok: false, errors: [{ type: "SearchFilesNoTargetFileError" }] }` である。
`scanFilePath()` はこれを `ok`、`ignored`、`error` に対応させる。

データはパスの一覧とルールの一覧なので、関係の図は必要ない。

## API・インターフェース

### CLI

- オプションなし：`{ ignoreFileNames: [".gitignore", ".textlintignore"] }`
- `--ignore-path <file>`：`{ ignoreFilePath: <file>, ignoreFileNames: [".gitignore"] }`。このオプションにデフォルト値はない。
- `--no-gitignore`：`ignoreFileNames` から `.gitignore` を除く。
- `--no-ignore`：`{ ignoreFileNames: [] }` で、`--ignore-path` も読まない。`.git` と `node_modules` のデフォルトのルールだけが残る。

MCP サーバーは CLI から同じオプションを受け取る。

### `createLinter()`

`CreateLinterOptions` は `ignoreFilePath` と `ignoreFileNames` を持つ。どちらも省略でき、両方を渡したときは walker が両方を使う。どちらかが無視するファイルは無視される。
デフォルトでは無視ファイルを読まないので、どの無視ファイルを適用するかはプログラムが決める。

### 失敗

- walker の制限を超えるパターン（たとえば 1024 個より多いパターンに展開される波括弧）は walker の `GlobPatternError` を投げ、実行はそのエラーで止まる。
- 存在しない `ignoreFilePath` のファイルはルールを持たない。ほかの読み込みエラーは、原因を付けて `Failed to read ignore file: <path>` を投げる。

## 外部サービスとの連携方式

なし。`@secretlint/walker` はローカルのファイルシステムを読むライブラリである。textlint が必要とする `dot` オプションと `.gitignore` の意味を持ち、依存を持たないので選んだ。

## データの取り扱い設計

ファイルの検索は、1 回の実行のためにファイルとディレクトリの名前と無視ファイルの行を読み、何も保存しない。

## 認証認可に関する特記事項

なし。ファイルの検索は、textlint を実行する利用者が読めるものだけを読む。

## セキュリティ上の留意事項

- `followSymlinks: false` により、走査は引数のディレクトリの中にとどまる。
- walker は正規表現を使わずに glob パターンと無視のルールを照合するので、時間はパスの長さに比例し、制限を超えるパターンは長い実行ではなくエラーになる。

## デプロイに関する特記事項

これはメジャーバージョンの破壊的変更である。`.textlintignore` の行の意味が変わり、サブディレクトリの `.textlintignore` ファイルを読み、`--ignore-path` はそれらを置き換え、デフォルトで `.gitignore` ファイルを読み（`--no-gitignore` で止める）、`engines.node` は `>=22.18.0`（`@secretlint/walker` が必要とする）になる。移行ガイドが変更を説明する。

## 検討した代替手段

### Node.js の `fs.globSync()`（#2254）

依存はないが、`dot` オプションがない。パターンを書き換えて `dot: true` を模倣すると検索が遅くなり（textlint のリポジトリで `**/*.md`：glob は 16–26 ms、64–79 ms）、Node.js が `**` の下のドットファイルを見つけるのは `^22.22.1 || >=24.13.1` からである。

### walker と minimatch で node-glob の意味を保つ（#2252）

`.textlintignore` の行の意味（`cwd` からの glob パターン）と glob の構文を保てるが、`minimatch` と、node-glob の方法で無視パターンを照合するコードが加わる。
textlint はどのみちメジャーバージョンで変わるので、`.textlintignore` は利用者が知っている `.gitignore` の意味を持ち、walker 自身の照合を使う。

### デフォルトでは `.gitignore` を読まない

ESLint、Biome、markdownlint-cli2 は利用者が有効にしたときだけ `.gitignore` を読み、Prettier、oxlint、Ruff はデフォルトで読む。
textlint はどのみちメジャーバージョンで変わり、walker を共有する secretlint はデフォルトで `.gitignore` を読み、`--no-gitignore` を持つ。
読めば `dist/` のような生成した文書を `.textlintignore` なしで除けるので textlint は読み、無視されたファイルを Lint する利用者には `--no-gitignore` を用意する。

### node-glob を使い続ける

glob は依存を通じて脆弱性の報告を受け（#2251）、その `ignore` オプションは `.textlintignore` に `.gitignore` と異なる意味を与える（`docs/sub` はその中のファイルを無視しない）。

## 未決事項

次の 2 つは `@secretlint/walker` 15.0.0 から来るずれで、walker の修正に残す。

- `cwd` の外から始まる glob（`../shared/**/*.md`）は、そのディレクトリの下で見つけた `.textlintignore` ファイルを適用する。Requirements では、無視ファイルは `cwd` の外に適用しない。`cwd` の外のファイルのパスは影響を受けない。
- 最初のセグメントに glob の文字を持つ絶対パスの glob（`/*.md`）は、`/` ではなく `cwd` から走査される。
