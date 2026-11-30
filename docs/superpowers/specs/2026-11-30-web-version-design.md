# JXLPress ブラウザ版 設計

## 目的と背景

- インストール不要で、ブラウザを開くだけで JPEG XL 変換を試せるようにする。
- ネイティブ版はコード署名の取得が難しく（macOS は ad-hoc 署名のみ、Windows は SignPath 申請中）、初回起動時の警告が利用の障壁になっている。ブラウザ版はこの問題を回避する入口になる。
- ネイティブ版（Electron）は残す。ブラウザ版はネイティブ版と「同程度の機能」を持つ。

## ゴール

- ネイティブ版と同じ UI・同じ変換結果（同じ libjxl バージョン、同じ `cjxl` 引数）をブラウザで提供する。
  - JPEG のロスレス再圧縮（`--lossless_jpeg=1`、ビット単位で元 JPEG に復元可能）を含む。
  - Distance / Effort / 詳細オプション / 追加 `cjxl` 引数 / EXIF・XMP・JUMBF の削除を含む。
  - HEIC / HEIF（ICC・nclx・EXIF 引き継ぎ）、WebP / AVIF / BMP / ICO（ブラウザでデコード → PNG、WebP の EXIF 引き継ぎ）を含む。
  - 元画像と変換結果のスライダー比較プレビューを含む。
  - 複数ファイル・フォルダのドロップ、並列変換、キャンセル。
- 画像はブラウザ内だけで処理し、サーバーへ送らない。
- 静的ファイルのみで動く（GitHub Pages で配信）。

## 非ゴール

- 更新確認（ブラウザ版は常に最新が配信される）。
- 「最近使った項目」。
- アプリケーションメニュー（ファイル / 編集 / ヘルプ）。必要な操作はページ内のボタンとキーボードショートカットで提供する。
- 「Finder / エクスプローラーで表示」。
- 「元と同じ場所」への保存（ブラウザは元ファイルの場所を知り得ない）。
- WASM 内のマルチスレッド（下記「制約」）。
- PWA 化・オフライン対応（後で検討してよいが今回の範囲外）。
- スマホ向けのレイアウト・検証。

## アンチゴール（動いても失敗とみなすもの）

- ネイティブ版と同じ設定で、変換結果が異なる（別 libjxl バージョン、別の引数解釈）。「同じ」の基準は下記「変換結果の同一性」。
- 画像が外部に送信される、または送信されると誤解される作り。
- UI のコードがネイティブ版とブラウザ版で二重化し、機能追加のたびに両方を直す必要がある状態。
- ネイティブ版の既存の動作・テストが壊れる。

## 制約

- GitHub Pages では COOP / COEP ヘッダーを設定できないため `SharedArrayBuffer` が使えない。よって WASM はシングルスレッドでビルドし、並列化は「ファイルごとに Web Worker を分ける」で行う。詳細オプションの「スレッド数」はブラウザ版では非表示にする。
- wasm32 のメモリ上限（最大 4GB、実質はブラウザ依存）により、非常に大きな画像は失敗しうる。失敗時はエラーとして表示する（ネイティブ版を案内する文言を添える）。
- 「フォルダに直接保存」は File System Access API（`showDirectoryPicker`）に依存し、Chrome / Edge 系のみ対応。
- libjxl のバージョンはネイティブ版と同じ `LIBJXL_TAG`（`.github/workflows/release.yml`、現在 v0.13.0）に揃える。
- コードスタイルは既存コードに合わせる（タブ、Mr.doob スタイル）。

## 検討した方式

| 方式 | 内容 | トレードオフ | 判断 |
|---|---|---|---|
| **A. UI 共通 + `cjxl`/`djxl` を WASM 化** | renderer の `window.api` をブラウザ実装に差し替え、libjxl の CLI ツールを Emscripten でビルドして仮想 FS 上で同じ引数で実行 | 機能差が最小、`cjxl-args.js` を共有できる。Emscripten ビルドを CI に追加する手間と、数 MB の WASM 配信 | **採用** |
| B. `@jsquash/jxl` など既製 WASM | ピクセルからのエンコードのみ | JPEG ロスレス再圧縮・追加引数・メタデータ引き継ぎを失う。「同程度の機能」に反する | 不採用 |
| C. ブラウザ版を別コードで新規作成 | UI を作り直す | UI が二重化し、機能を揃え続けるコストが大きい | 不採用 |

保存方法は「ダウンロード / ZIP を既定、対応ブラウザでは "フォルダに直接保存" も選べる」に決定（ユーザー選択）。

## 変換結果の同一性（Claude の判断）

- ロスレス（Distance 0）と JPEG ロスレス再圧縮は、同じ `LIBJXL_TAG` のネイティブ `cjxl` とバイト一致を目標とする。少なくとも `djxl` での復号結果（JPEG 再圧縮は復元した JPEG）が一致することを必須とする。
- 非可逆（Distance > 0）は SIMD 実装の違いでバイト一致しないことを許容する。同じバージョン・同じ引数であることを保証し、サイズと見た目が同等であることを確認する。
- 比較の基準は、検証する人の手元のネイティブ版（macOS ビルドまたは Windows 公式バイナリ）とする。どちらか一方で一致すればよい。
- WebP / AVIF / BMP / ICO はブラウザのデコーダーを通すため、ブラウザ間での差は許容する（ネイティブ版も Chromium のデコーダーを使っている）。

## 決定事項（ユーザーと合意済み）

- 方式 A。
- 対応ブラウザ: デスクトップの Chrome / Edge / Firefox / Safari 最新版。スマホは「動けば使える」扱いで、専用レイアウトや検証はしない。
- 保存方法: 既定はダウンロード。1 件ずつのダウンロードに加え「すべて ZIP で保存」。File System Access API 対応ブラウザでは保存先フォルダを選んで直接書き込むモードも選べ、その場合は同名ファイルの扱い（改名 / 上書き / スキップ）をネイティブ版と同じく選べる。

## 設計（Claude の判断。ユーザーが修正可能）

### 全体構成

```
src/
  renderer/        既存 UI（共通）。window.api 経由でのみ外部とやり取り
  main/            Electron main（既存）。preload で window.api を提供
  web/             ブラウザ版エントリ。window.api のブラウザ実装、Worker、ページ固有の差分
  shared/          main と web の両方が使う、Node 非依存の変換ロジック
```

- `window.api` が唯一の境界。ブラウザ版は `src/web/` で同じ形のオブジェクトを `window.api` に設定してから `renderer.js` を読み込む。
- renderer はネイティブ前提の操作（メニュー、Reveal、最近使った項目、更新確認、出力モード「元と同じ場所」、スレッド数）を、`window.api` が提供する機能フラグ（例: `window.api.features`）を見て表示・非表示を切り替える。プラットフォーム名で分岐しない。

### ファイルの識別

- renderer は現在 `item.path`（絶対パス）を識別子・表示名・拡張子判定・出力名の元に使っている。ブラウザ版では `File` オブジェクトに一意 ID を振り、`path` 相当として扱う（例: `web:<id>/<相対パス>`）。`fileName` / `extensionOf` は表示名から計算できる形にする。
- ブラウザ版の `window.api.readFile( id )` は対応する `File` の bytes を返す。
- フォルダのドロップは `DataTransferItem.webkitGetAsEntry()` で再帰展開し、ネイティブ版の `expandPaths` と同じく隠しファイルを除外し、対応拡張子のみ追加する。
- ファイル選択ダイアログは `<input type="file" multiple>`（フォルダは `webkitdirectory`）。

### 変換ロジックの共有

- `src/main/main.js` の `encode()` 前処理（HEIF デコード → PAM、ICC / nclx / EXIF の抽出、WebP EXIF 抽出、`buildArgs` 呼び出し）を、ファイル I/O を伴わない純粋な関数として `src/shared/` に切り出す。入力は bytes、出力は「仮想ファイル名 → bytes」の一覧と `cjxl` 引数。
  - `heif.js`・`extractWebpExif` の `Buffer` 依存を `Uint8Array` / `DataView` に置き換える（ネイティブ版の既存テストを通したまま）。
  - Electron main はこの結果を一時ディレクトリに書き出して従来どおり `cjxl` を spawn する。Web Worker は Emscripten の MEMFS に書いて WASM の `cjxl` を実行する。
- `cjxl-args.js` は両者で共有する。

### WASM 化した libjxl

- libjxl（`LIBJXL_TAG`）の `cjxl` と `djxl` を Emscripten でビルドする。ネイティブ macOS 版と同様に依存は静的リンクし、GIF 入力のため giflib も含める。
- 実行モデル: 1 回の変換ごとに Worker 内で Emscripten モジュールをインスタンス化し、`callMain( args )` で実行する（CLI の `main` は複数回呼び出し前提でないため）。コンパイル済みの `WebAssembly.Module` は Worker 内でキャッシュして再利用する。
- 標準出力 / 標準エラー出力を取り込み、ネイティブ版と同じ `log` / `message` として返す。
- ビルドスクリプトは `scripts/build-cjxl-wasm.sh`（既存の `build-cjxl-mac.sh` と同じ流儀、生成物は `vendor/cjxl/wasm/`、git 管理外）。CI では emsdk をセットアップしてビルドし、`LIBJXL_TAG` とスクリプトのハッシュでキャッシュする。

### 並列実行とキャンセル

- Worker プールのサイズは `navigator.hardwareConcurrency` を基準に、ネイティブ版の並列数設定と同じ考え方で決める。
- キャンセル（`window.api.cancel( ids )`）は該当 Worker を `terminate()` して作り直す。プレビュー用には専用の Worker を持ち、新しいプレビュー要求で前の処理を打ち切る（ネイティブ版の `PREVIEW_JOB` と同じ挙動）。

### プレビュー・サムネイル

- プレビュー: Worker で `cjxl` → `djxl`（PNG 出力）を実行し、PNG bytes を返す。renderer 側の表示処理はそのまま使う。
- サムネイル: ブラウザが表示できる形式は `createImageBitmap` で縮小する。HEIC は Worker で libheif-js、JXL は Worker で `djxl` を使う。ネイティブ版の `THUMBNAIL_SIZE` と同時実行数の上限に合わせる。

### 保存

- 出力設定 UI は、ブラウザ版では「ダウンロード」「フォルダに保存（対応ブラウザのみ表示）」の 2 択にする。
- ダウンロードモード: 変換が終わったものから一覧の各行に「ダウンロード」ボタンを出し、ツールバーに「すべて ZIP で保存」を置く。変換結果の bytes はメモリ（Blob）に保持し、一覧から削除・クリアしたら解放する。ZIP 内で名前が重複する場合は、ネイティブ版の改名規則（`name-1.jxl`）と同じ規則で振り分ける。ZIP は無圧縮（STORE）でよい（JXL は既に圧縮済み）。
- フォルダ保存モード: `showDirectoryPicker()` で選んだフォルダに書き込む。同名ファイルの扱い（改名 / 上書き / スキップ）と並列ジョブ間の名前予約は、ネイティブ版の `resolveOutputPath` / `reservedOutputs` と同じ規則。フォルダハンドルは IndexedDB に保存し、次回は権限の再確認（`requestPermission`）で再利用する。
- 設定の保存は既存どおり `localStorage`（renderer の `saveSettings`）。

### クリップボード

- `paste` イベントでクリップボード内の画像（および画像ファイル）を受け取り、一覧に追加する。ネイティブ版のメニュー経由の貼り付けの代わり。

### 配信とビルド

- Web 版のバンドルには Vite を使う（CommonJS の共有モジュールと `libheif-js` の WASM を扱うため）。`npm run web:dev` / `npm run web:build`。
- GitHub Pages のプロジェクト URL（`https://yomotsu.github.io/jxlpress/`）で配信する。Vite の `base` は相対（`./`）にし、独自ドメインに移っても動くようにする（Claude の判断）。
- タグ push で `web:build` の成果物をデプロイするワークフローを追加する（`.github/workflows/pages.yml`。既存の release ワークフローとは独立し、片方が失敗してももう片方は公開できる）。WASM のビルドはこのワークフロー内で行い、`LIBJXL_TAG` とビルドスクリプトのハッシュでキャッシュする（Claude の判断）。
- ページ上に「画像はブラウザ内で処理され、送信されません」と明記し、ネイティブ版のダウンロードリンクを置く。
- ライセンス表記（`licenses/THIRD_PARTY_NOTICES.txt` 相当、LGPL の libheif-js を含む）をページから参照できるようにする。

### テスト

- 既存の `node --test` を維持する。`src/shared/` に切り出した関数は Node で単体テストする（HEIF フィクスチャで、切り出し前後の出力が同一であることを確認）。
- WASM `cjxl` の結果が同じ `LIBJXL_TAG` のネイティブ `cjxl` とバイト一致することを、代表的な入力（PNG、JPEG ロスレス再圧縮、HEIC）で確認する手順またはスクリプトを用意する。

## ビルダーに任せること

- Vite の具体的な設定、Worker とメインスレッド間のメッセージ形式。
- Emscripten のビルドフラグ（`-O3`、`ALLOW_MEMORY_GROWTH`、`MODULARIZE` など）と、ビルドするターゲットの最小化。
- ZIP 生成の実装（小さな自前実装か軽量ライブラリか）。
- 機能フラグの具体的な名前と粒度。
- ブラウザ版のページ見出し・説明文の文言。
