# JXLPress ブラウザ版 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 既存の Electron 版と UI・変換ロジックを共有し、libjxl の `cjxl` / `djxl` を WASM 化して、GitHub Pages で動くブラウザ版 JXLPress を作る。

**Architecture:** renderer は `window.api` だけを境界とし、ブラウザ版は `src/web/api.js` が同じ形の `window.api` を提供する。Node 非依存の変換前処理・引数生成・出力名決定は `src/shared/*.mjs`（ESM）に置き、Electron main は `require()`（Node 24 の require(esm)）で、ブラウザ版は Vite 経由で読む。ブラウザ版の変換は Web Worker 内で Emscripten 版 `cjxl` / `djxl` を `callMain` で実行する。

**Tech Stack:** Electron 45（Node 24）、Emscripten（emsdk、ビルドスクリプト内でローカル導入）、Vite、libheif-js 1.23.5、File System Access API、IndexedDB、GitHub Actions / Pages。

**Spec:** `docs/superpowers/specs/2026-11-30-web-version-design.md`

## Global Constraints

- libjxl は `LIBJXL_TAG`（現在 `v0.13.0`、`.github/workflows/release.yml`）と同じタグを使う。
- 画像はブラウザ外へ送信しない。ブラウザ版は外部オリジンへ一切リクエストしない（フォント・CDN も不可）。
- 静的ファイルのみ。COOP / COEP を前提にしない（`SharedArrayBuffer`・WASM pthread 不使用）。
- 対応ブラウザ: デスクトップの Chrome / Edge / Firefox / Safari 最新版。スマホ向け対応はしない。
- ネイティブ版の既存の挙動・`npm test` を壊さない。
- コードスタイルは既存コードに合わせる（タブ、Mr.doob スタイル、シングルクォート、ブロック内の前後空行）。
- UI 文言は日本語。ページに「画像はブラウザ内で処理され、送信されません」を明記する。
- 非可逆は SIMD 差によるバイト差を許容。ロスレスと JPEG ロスレス再圧縮はネイティブとバイト一致が目標、最低でも復号結果一致。
- Vite の `base` は `'./'`。配信 URL は `https://yomotsu.github.io/jxlpress/`。

## Review Focus

1. **同名ファイルの衝突**（別フォルダの `photo.jpg` 2 枚、`photo.jpg` と `photo.webp`）→ ZIP 内・フォルダ保存とも `photo.jxl`, `photo-1.jxl` と振り分けられ、上書きされない。Task 3 のテストで固定。
2. **WASM のメモリ不足やクラッシュ**（巨大画像）→ その項目だけ「エラー」になり、ネイティブ版を案内するメッセージが出て、残りの変換は続く。Task 6 のプールテスト「worker crash marks job error and replaces worker」で固定。
3. **変換中の中止**→ 実行中の項目は「中止」、待機中も「中止」、その直後の再変換は正常に動く。Task 6 のテスト「cancel terminates and next job runs」で固定。
4. **保存先フォルダの権限切れ**（再読み込み後、権限拒否、フォルダ削除）→ 変換前に権限を再要求し、拒否されたら「出力先フォルダを選択してください」と表示して変換しない。Task 7 のテスト「folder mode without permission refuses」で固定。
5. **非対応ブラウザでの設定復元**（Chrome で `folder` を保存 → Firefox で開く）→ 「フォルダに保存」は表示されず、`download` にフォールバックする。Task 4 のテスト「normalizeOutputMode falls back to first mode」で固定。

---

## File Structure

| パス | 役割 |
|---|---|
| `src/shared/cjxl-args.mjs` | （移動）`buildArgs` ほか。`src/main/cjxl-args.js` から ESM 化 |
| `src/shared/heif.mjs` | （移動）HEIF デコード・メタデータ。`Buffer` → `Uint8Array` |
| `src/shared/webp-exif.mjs` | `extractWebpExif`（main.js から移動） |
| `src/shared/prepare-encode.mjs` | 入力 bytes → 仮想ファイル群と `cjxl` 引数（I/O なし） |
| `src/shared/output-names.mjs` | 出力名の決定（改名 / 上書き / スキップ、予約） |
| `src/main/main.js` | 上記を使うように変更。preload に `features` 等を追加 |
| `src/main/preload.js` | `features`, `pathsFromDrop`, `discard` を追加 |
| `src/renderer/renderer.js` / `index.html` / `style.css` | 機能フラグ対応、ダウンロード・ZIP UI、ブラウザ版用要素（非表示既定） |
| `src/renderer/settings-normalize.mjs` | 保存済み設定の正規化（テスト可能な純関数） |
| `scripts/build-cjxl-wasm.sh` | Emscripten で `cjxl` / `djxl` をビルド → `vendor/cjxl/wasm/` |
| `scripts/compare-wasm.mjs` | ネイティブと WASM の出力比較 |
| `src/web/engine.mjs` | Emscripten モジュールのロードと `runTool( name, args, files )` |
| `src/web/engine-worker.js` | Worker 本体（prepare → cjxl → djxl → サムネイル） |
| `src/web/worker-pool.mjs` | Worker プール、キャンセル、クラッシュ時の作り直し |
| `src/web/zip.mjs` | STORE 方式の ZIP 生成（CRC32 込み） |
| `src/web/file-registry.mjs` | `File` ↔ 仮想パス、ドロップ / input / paste からの登録 |
| `src/web/output-store.mjs` | 変換結果 Blob の保持・ダウンロード・フォルダ書き込み・IDB のハンドル保存 |
| `src/web/api.js` | `window.api` のブラウザ実装 |
| `src/web/main.js` | `import './api.js'; import '../renderer/renderer.js';` |
| `vite.config.mjs` | ルート `src/renderer`、HTML 変換、出力 `dist-web/` |
| `.github/workflows/pages.yml` | WASM ビルド（キャッシュ）→ `web:build` → Pages デプロイ |

---

### Task 1: 共有モジュールを ESM 化し `Buffer` 依存をなくす

**Files:**
- Create: `src/shared/cjxl-args.mjs`, `src/shared/heif.mjs`, `src/shared/webp-exif.mjs`
- Delete: `src/main/cjxl-args.js`, `src/main/heif.js`
- Modify: `src/main/main.js:10-11`, `src/main/main.js:802-827`（`extractWebpExif` を削除し import）
- Test: `test/cjxl-args.test.js`, `test/heif.test.js`, Create `test/webp-exif.test.js`

**Interfaces:**
- Produces:
  - `src/shared/cjxl-args.mjs`: `export { buildArgs, splitArgs, DEFAULT_OPTIONS, NATIVE_EXTENSIONS, DECODED_EXTENSIONS, HEIF_EXTENSIONS }`（シグネチャ不変）
  - `src/shared/heif.mjs`: `export { decodeHeif, toPam, readHeifMetadata, resetExifOrientation, nclxToColorSpace }`。入力は `Uint8Array`（`Buffer` も可）、戻り値のバイト列はすべて `Uint8Array`。
  - `src/shared/webp-exif.mjs`: `export function extractWebpExif( bytes: Uint8Array ): Uint8Array | null`
- main.js からは `const { buildArgs, ... } = require( '../shared/cjxl-args.mjs' );` の形で読む。

- [ ] **Step 1: テストの読み込み先を変更し、`Uint8Array` を前提にしたテストを追加**
  - `test/cjxl-args.test.js`, `test/heif.test.js` の `require` を `../src/shared/*.mjs` に変更。
  - `test/heif.test.js` に追加: `toPam returns a Uint8Array` — `assert.ok( toPam( { width: 1, height: 1, hasAlpha: false, pixels: new Uint8Array( 3 ) } ) instanceof Uint8Array )`、`readHeifMetadata accepts a plain Uint8Array` — フィクスチャを `new Uint8Array( await fs.readFile( fixturePath ) )` で渡し、Buffer で渡したときと `Buffer.from( result.exif )` / `Buffer.from( result.icc )` が一致。
  - 既存テストで `Buffer` と比較している箇所は `Buffer.from( actual )` で包む。
  - `test/webp-exif.test.js`: `extracts EXIF chunk and strips Exif\0\0 prefix`（RIFF/WEBP + `VP8 ` 偶数パディング付き + `EXIF` チャンクを手組みし、TIFF 部分だけ返る）、`returns null for non-WebP`、`returns null when no EXIF chunk`。

- [ ] **Step 2: 失敗を確認** — Run: `npm test` / Expected: `Cannot find module '../src/shared/...'` で FAIL

- [ ] **Step 3: 実装** — 2 ファイルを `.mjs` に移し `export` に変更。`Buffer.*` を `Uint8Array` / `DataView` / `TextEncoder`・ASCII 比較ヘルパーに置換。libheif は `import libheifFactory from 'libheif-js/wasm-bundle';` ではなく現行どおりの遅延読み込みを保つため `const { default: libheif } = await import( 'libheif-js/wasm-bundle' )` を `decodeHeif` 内で 1 回だけ行う。`extractWebpExif` を main.js から移す。main.js は `require( '../shared/*.mjs' )` に切り替え、`fsp.writeFile` に `Uint8Array` を渡す。

- [ ] **Step 4: 確認** — Run: `npm test` / Expected: 全件 PASS。Run: `npm start` で HEIC・WebP・JPEG を 1 枚ずつ変換して成功すること。

- [ ] **Step 5: パッケージ版で require(esm) が asar 内で動くことを確認** — Run: `npx electron-builder --mac --dir --publish never`（Windows 環境なら `--win --dir`）後、生成アプリを起動して HEIC を変換。Expected: 変換成功。

- [ ] **Step 6: Commit** — `refactor: move shared conversion helpers to ESM without Buffer`

### Task 2: 変換前処理を I/O なしの関数に切り出す

**Files:**
- Create: `src/shared/prepare-encode.mjs`, `test/prepare-encode.test.js`
- Modify: `src/main/main.js:899-986`（`encode` を `prepareEncode` 利用に書き換え）

**Interfaces:**
- Consumes: Task 1 の全 export
- Produces:
```js
// inputName: 元ファイル名（拡張子判定・JPEG 判定に使用）
// bytes: 元ファイルの内容。pngBytes: ブラウザでデコード済み PNG（WebP/AVIF/BMP/ICO）
// 戻り値の files は作業ディレクトリ相対名 → bytes。args の入出力パスもその相対名。
export async function prepareEncode( { inputName, bytes, pngBytes = null, options, outputName = 'output.jxl' } )
	: Promise<{ files: Map<string, Uint8Array>, args: string[] }>
```
  - 入力ファイル名の規則: ネイティブ形式は `input<元の拡張子>`、`pngBytes` があれば `input.png`、HEIF は `input.pam`。補助ファイルは `exif.bin`, `icc.bin`。
  - `buildArgs` には `sourcePath: inputName` を渡す（JPEG 判定のため）。
  - HEIF デコード失敗時のメッセージは現行と同一（`HEIC のデコードに失敗しました: …`）。

- [ ] **Step 1: テストを書く** (`test/prepare-encode.test.js`)
  - `jpeg input is passed through with lossless_jpeg`: `inputName: 'a.JPG'`, bytes `[1,2,3]` → `files.get( 'input.JPG' )` が同一、`args` に `'--lossless_jpeg=1'` を含み `--distance=` を含まない、`args[0] === 'input.JPG'`, `args[1] === 'output.jxl'`。
  - `webp with pngBytes writes input.png and exif.bin`: Task 1 と同じ手組み WebP → `files` に `input.png`, `exif.bin`、`args` に `'-x', 'exif=exif.bin'`。
  - `webp exif is omitted when stripExif`: `options.stripExif = true` → `files.has( 'exif.bin' ) === false` は不要、`args` に `exif=exif.bin` を含まない。
  - `heic fixture yields pam, icc and orientation-reset exif`: `test/fixtures/p3-exif.heic` → `input.pam`, `icc.bin`, `exif.bin`、`args` に `icc_pathname=icc.bin`。
  - `heic decode failure message`: 壊れたバイト列 + `inputName: 'x.heic'` → reject、`message` が `HEIC のデコードに失敗しました: ` で始まる。

- [ ] **Step 2: 失敗を確認** — Run: `node --test test/prepare-encode.test.js` / Expected: FAIL（モジュールなし）

- [ ] **Step 3: `prepareEncode` を実装し、main.js の `encode` を「`prepareEncode` → 一時ディレクトリに `files` を書く → `args` の先頭 2 要素と `-x key=<name>` を一時ディレクトリの絶対パスに解決 → spawn」に変更**。パス解決は `args.map( ( arg ) => files.has( arg ) ? path.join( tempDir, arg ) : arg.replace( /^(exif|icc_pathname)=(.+)$/, … ) )` の形で、出力は `output` の絶対パスに置換。`command` 表示は現行どおり絶対パスで組み立てる。

- [ ] **Step 4: 確認** — Run: `npm test` / Expected: PASS。`npm start` で PNG・JPEG・HEIC・WebP（EXIF 付き）を変換し、出力が Task 1 前の main ブランチの出力とバイト一致（`cmp`）。

- [ ] **Step 5: Commit** — `refactor: extract encode preparation into a pure shared module`

### Task 3: 出力名の決定を共有化

**Files:**
- Create: `src/shared/output-names.mjs`, `test/output-names.test.js`
- Modify: `src/main/main.js:876-897`（`resolveOutputPath` を利用に変更）

**Interfaces:**
- Produces:
```js
// exists: 既存ファイル判定（同期）。reserved: 処理中で予約済みの名前の Set（呼び出し側が add/delete）。
// 戻り値: 使う名前、または conflict === 'skip' で既存のとき null
export function resolveOutputName( inputName, { exists, reserved, conflict } ): string | null
export function jxlBaseName( inputName ): string   // 'photo.jpg' → 'photo'
```
  - 規則は現行 `resolveOutputPath` と同一: `base.jxl` → 予約済みでなく（`overwrite` または非存在）ならそれ、`skip` で存在なら null、それ以外は `base-1.jxl`, `base-2.jxl` … の最初の「予約されておらず存在しない」もの。
  - ネイティブは `exists = ( name ) => fs.existsSync( path.join( dir, name ) )`、予約はフルパスでなく `dir` ごとの名前で管理しても挙動が変わらないこと（現行は全体 Set にフルパス）— main.js は `reservedOutputs` をフルパス Set のまま使い、`reserved` には `{ has: ( name ) => reservedOutputs.has( path.join( dir, name ) ) }` を渡す。

- [ ] **Step 1: テストを書く**
  - `uses base name when free`: `resolveOutputName( 'photo.jpg', { exists: () => false, reserved: new Set(), conflict: 'rename' } ) === 'photo.jxl'`
  - `renames when exists`: exists は `photo.jxl` のみ true → `'photo-1.jxl'`
  - `renames past reserved names`: reserved `{ 'photo.jxl', 'photo-1.jxl' }` → `'photo-2.jxl'`
  - `overwrite keeps base name unless reserved`: exists true / overwrite → `'photo.jxl'`; reserved に `photo.jxl` → `'photo-1.jxl'`
  - `skip returns null when exists`
  - `different extensions collide`: `photo.jpg` → `photo.jxl` を reserved に追加後、`photo.webp` → `'photo-1.jxl'`
  - `jxlBaseName handles no extension and dotted names`: `'a'` → `'a'`, `'a.b.png'` → `'a.b'`

- [ ] **Step 2: 失敗を確認** — Run: `node --test test/output-names.test.js` / Expected: FAIL
- [ ] **Step 3: 実装し main.js を置き換え**
- [ ] **Step 4: 確認** — Run: `npm test` / Expected: PASS。`npm start` で同名 2 ファイルを「別名で保存」で変換し `-1` が付くこと。
- [ ] **Step 5: Commit** — `refactor: share output name resolution`

### Task 4: renderer を機能フラグで切り替え可能にする（ネイティブ版の挙動は不変）

**Files:**
- Create: `src/renderer/settings-normalize.mjs`, `test/settings-normalize.test.js`
- Modify: `src/renderer/renderer.js`, `src/renderer/index.html`, `src/renderer/style.css`, `src/main/preload.js`

**Interfaces:**
- Produces（`window.api` の追加分。ネイティブ実装は preload）:
```js
features: {
	outputModes: [ 'folder', 'same' ],   // 表示する出力モード。先頭が既定。web: [ 'download', 'folder' ]（folder は対応時のみ）
	threadsOption: true,                  // 詳細オプション「スレッド数」を表示
	updateCheck: true,                    // 起動時の更新確認と更新リンク
	zip: false,                           // 「すべて ZIP で保存」ボタン
	revealTitle: 'フォルダで表示',         // 行の出力ボタンの title。web: 'ダウンロード'
	revealIcon: '↗',                      // web: '↓'
	webNotice: false,                     // ブラウザ版の説明・ネイティブ版リンク・ライセンスリンク
	concurrency: null,                    // 並列数の上書き。null なら従来の floor( cpus / 2 )
	dropEntries: false,                   // drop 時に webkitGetAsEntry() のエントリも渡す（web: true）
},
pathsFromDrop( files: File[], entries: FileSystemEntry[] | null ): Promise<string[]>   // ネイティブ: files → webUtils.getPathForFile（DataTransfer は contextBridge を越えられないため、renderer が同期的に取り出して渡す）
discard( outputs: string[] ): Promise<void>        // ネイティブ: 何もしない
saveZip( outputs: string[] ): Promise<void>        // web のみ
```
  - `expandPaths` の戻り値要素に任意の `displayDir: string` を追加。renderer は `item.displayDir ?? parentPath( item.path )` を表示。
  - `convert` 結果に任意の `revealable: boolean`（未定義は `true` 扱い）。
- `src/renderer/settings-normalize.mjs`:
```js
export function normalizeOutputMode( saved, outputModes ): string   // saved が outputModes に含まれなければ outputModes[ 0 ]
```

- [ ] **Step 1: テストを書く** (`test/settings-normalize.test.js`)
  - `normalizeOutputMode keeps a supported mode`: `( 'same', [ 'folder', 'same' ] ) === 'same'`
  - `normalizeOutputMode falls back to first mode`: `( 'folder', [ 'download' ] ) === 'download'`、`( undefined, [ 'folder', 'same' ] ) === 'folder'`
- [ ] **Step 2: 失敗を確認** — Run: `node --test test/settings-normalize.test.js` / Expected: FAIL
- [ ] **Step 3: 実装**
  - `index.html`: 出力モードに `<label><input type="radio" name="output-mode" value="download" data-setting="outputMode"> ダウンロード</label>` を追加し、各ラジオの `label` に `data-output-mode` を付けて `outputModes` にないものは `hidden`。ツールバーに `<button id="save-zip" type="button" class="ghost" hidden>すべて ZIP で保存</button>`。`<div id="web-notice" class="web-notice" hidden>` に「画像はブラウザ内で処理され、送信されません。」「デスクトップ版のダウンロード（https://github.com/yomotsu/jxlpress/releases）」「ライセンス（`licenses/THIRD_PARTY_NOTICES.txt` へのリンク）」。`numThreads` の入力を含む `label` に `id="threads-option"`。
  - `renderer.js`:
    - `initialize`: `settings.outputMode = normalizeOutputMode( saved.outputMode, window.api.features.outputModes )`、`concurrency = window.api.features.concurrency ?? Math.max( 1, Math.floor( cpuCount / 2 ) )`。`features.updateCheck` が false なら `checkForUpdate` を呼ばない。`threadsOption` / `webNotice` で要素の表示切替。
    - 「元と同じ場所」以外で `outputDir` 必須チェックは `outputMode === 'folder'` のときだけ（現行どおり）。`download` モードの `convert` には `outputDir: ''` を渡し、web 側が `outputMode` を見られるよう `job.outputMode` を追加で渡す。
    - drop ハンドラで `files = [ ...event.dataTransfer.files ]` と、`features.dropEntries` が true のときだけ `entries = [ ...event.dataTransfer.items ].map( ( item ) => item.webkitGetAsEntry && item.webkitGetAsEntry() ).filter( Boolean )`（それ以外は null）を await より前に同期的に取り出し、`window.api.pathsFromDrop( files, entries )` を呼ぶ。
    - `renderRow`: `reveal.hidden = item.status !== 'done' || ! item.output || item.revealable === false`、`reveal.title = features.revealTitle`、`reveal.textContent = features.revealIcon`。`dir` は `item.displayDir ?? parentPath( item.path )`。
    - `removeItem` と `convertItems` の再変換時に旧 `item.output` を `window.api.discard( [ output ] )`。
    - `save-zip`: `features.zip && outputMode === 'download'` かつ `done` かつ `item.output` のある行が 1 つ以上で表示。押下で `window.api.saveZip( outputs )`。
  - `preload.js`: 上記ネイティブ値の `features`、`pathsFromDrop: async ( files ) => files.map( ( file ) => webUtils.getPathForFile( file ) ).filter( Boolean )`、`discard: async () => {}`。
- [ ] **Step 4: 確認** — Run: `npm test` / Expected: PASS。`npm start` で、出力モードが「元と同じ場所 / 指定フォルダ」の 2 つだけ表示され、ZIP ボタンとブラウザ版の説明が出ず、スレッド数が表示され、ドロップ・変換・「フォルダで表示」・同名改名が従来どおり動くこと。
- [ ] **Step 5: Commit** — `refactor: let the renderer adapt to host features`

### Task 5: `cjxl` / `djxl` の WASM ビルド

**Files:**
- Create: `scripts/build-cjxl-wasm.sh`, `scripts/compare-wasm.mjs`
- Modify: `.gitignore`（`vendor/cjxl/*/` で既にカバーされることを確認、`.build-cjxl-wasm/` を追加）、`package.json`（`"build-cjxl-wasm": "bash scripts/build-cjxl-wasm.sh"`）

**Interfaces:**
- Produces: `vendor/cjxl/wasm/cjxl.mjs`, `cjxl.wasm`, `djxl.mjs`, `djxl.wasm`。各 `.mjs` は Emscripten の `MODULARIZE` + `EXPORT_ES6` のファクトリ（`default export createModule( moduleArg ) → Promise<Module>`）で、`Module.callMain( args ): number` と `Module.FS` を公開し、`INVOKE_RUN=0`、`EXIT_RUNTIME=1`、`ALLOW_MEMORY_GROWTH=1`、`MAXIMUM_MEMORY=4GB`、`ENVIRONMENT=web,worker,node`、`FORCE_FILESYSTEM=1`。
- Usage: `scripts/build-cjxl-wasm.sh [libjxl tag]`（引数なしは最新リリース。CI は `LIBJXL_TAG` を渡す）

- [ ] **Step 1: スクリプトを書く** — `build-cjxl-mac.sh` の流儀に揃える（`set -euo pipefail`、作業ディレクトリ `.build-cjxl-wasm/`、venv に cmake/ninja、emsdk を作業ディレクトリに clone して `latest` を install/activate、libjxl をタグで shallow clone + submodules、giflib 5.2.2 を `emcc` で静的ビルド）。libjxl は `emcmake cmake -G Ninja -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTING=OFF -DJPEGXL_ENABLE_TOOLS=ON -DJPEGXL_STATIC=ON -DJPEGXL_ENABLE_DEVTOOLS=OFF -DJPEGXL_ENABLE_BENCHMARK=OFF -DJPEGXL_ENABLE_EXAMPLES=OFF -DJPEGXL_ENABLE_MANPAGES=OFF -DJPEGXL_ENABLE_DOXYGEN=OFF -DJPEGXL_ENABLE_SJPEG=OFF -DJPEGXL_ENABLE_OPENEXR=OFF -DJPEGXL_BUNDLE_LIBPNG=ON -DCMAKE_EXE_LINKER_FLAGS="<上記 -s フラグ>"`、ターゲット `cjxl djxl` のみ。成果物を `vendor/cjxl/wasm/` へ `.mjs` 名で配置。pthread は無効（`-pthread` を付けない）。
- [ ] **Step 2: ビルド** — Run: `npm run build-cjxl-wasm -- v0.13.0` / Expected: `vendor/cjxl/wasm/` に 4 ファイル。
- [ ] **Step 3: スレッドなしで実行できることを確認** — スレッドを作れない環境のため、web 版は常に `--num_threads=0` を付ける前提。`node -e` で `cjxl.mjs` をロードし `FS.writeFile( 'in.png', … ); callMain( [ 'in.png', 'out.jxl', '--num_threads=0' ] )` が 0 を返すこと。`--num_threads` 省略時に失敗する場合はその旨を Task 6 のメモとしてスクリプト冒頭コメントに残す。
- [ ] **Step 4: 比較スクリプトを書く** — `node scripts/compare-wasm.mjs <native cjxl> <native djxl> <files...>`: 各ファイルを `prepareEncode`（Task 2）で用意し、ネイティブ（一時ディレクトリ + spawn）と WASM（Node でロード、`--num_threads=0`）の両方で Distance 0 と既定設定（JPEG はロスレス再圧縮）を変換。出力を表で表示: `file / mode / bytes equal / decoded equal`。decoded equal は両出力を同じ djxl（ネイティブ）で PNG（JPEG 再圧縮は `.jpg`）に戻して比較。ロスレスと JPEG で decoded equal が false なら exit code 1。
- [ ] **Step 5: 比較を実行** — Run: `node scripts/compare-wasm.mjs vendor/cjxl/darwin-arm64/cjxl vendor/cjxl/darwin-arm64/djxl <PNG> <JPEG> test/fixtures/p3-exif.heic <GIF>` / Expected: ロスレス・JPEG の行が decoded equal = yes、exit 0。結果を PR 説明に貼る。
- [ ] **Step 6: Commit** — `build: add Emscripten build of cjxl / djxl and a native comparison script`

### Task 6: Worker とプール

**Files:**
- Create: `src/web/engine.mjs`, `src/web/engine-worker.js`, `src/web/worker-pool.mjs`, `test/worker-pool.test.js`

**Interfaces:**
- Consumes: Task 2 `prepareEncode`、Task 5 の `cjxl.mjs` / `djxl.mjs`
- Produces:
  - `engine.mjs`: `export async function runTool( name: 'cjxl' | 'djxl', args: string[], files: Map<string, Uint8Array>, outputs: string[] ): Promise<{ code: number, output: string, files: Map<string, Uint8Array> }>` — 毎回モジュールを新規インスタンス化（`WebAssembly.Module` はキャッシュ）、作業ディレクトリ `/work` に書いて実行、`print` / `printErr` を `output` に集め、`outputs` の名前を読み出して返す。`ExitStatus` 例外は `code` に変換。`args` には常に `--num_threads=0` を追加（cjxl のみ。djxl も対応していれば付ける）。
  - Worker メッセージ（`postMessage`、`Transferable` で bytes を渡す）:
    - 要求 `{ type: 'convert', inputName, bytes, pngBytes, options }` → 応答 `{ status: 'done', bytes, elapsed, log, command }` または `{ status: 'error', message, log, command }`
    - 要求 `{ type: 'preview', inputName, bytes, pngBytes, options }` → 応答 `{ status: 'done', jxlSize, pngBytes, elapsed, command }` / error
    - 要求 `{ type: 'thumbnail', inputName, bytes, size: 160 }` → 応答 `{ status: 'done', dataUrl }` / `{ status: 'error' }`（HEIC は `decodeHeif` → `OffscreenCanvas`、JXL は `djxl` → PNG → `createImageBitmap`、それ以外は `createImageBitmap` を縮小して `convertToBlob( { type: 'image/png' } )` → data URL）
    - `command` はユーザー表示用に `cjxl <args>` を組み立てたもの。`message` は出力の最終行（ネイティブ版 `failure()` と同じ）。
    - モジュール側の例外（メモリ不足など）は `status: 'error'`、`message` に `メモリが足りないため変換できませんでした。大きな画像はデスクトップ版をお使いください。`（`RangeError` / `Aborted(OOM)` / `memory` を含む場合）。
  - `worker-pool.mjs`:
```js
export class WorkerPool {
	constructor( createWorker: () => Worker, size: number )
	run( id: string, message: object, transfer?: Transferable[] ): Promise<object>   // 応答オブジェクト
	cancel( ids: string[] ): void   // 実行中は terminate して作り直し、待機中は除去。どちらも { status: 'cancelled' } で resolve
	get size(): number
}
```
  - Worker の `error` イベント・`messageerror` は、その job を `{ status: 'error', message: <上記メモリ文言 or 'エンジンが停止しました。'> }` で resolve し、Worker を作り直す。

- [ ] **Step 1: テストを書く**（`createWorker` に `EventTarget` ベースのフェイク Worker を注入し Node で実行）
  - `runs jobs up to pool size in parallel`（size 2、3 件投入 → 同時に `postMessage` されるのは 2 件）
  - `cancel terminates and next job runs`（実行中 job を cancel → `{ status: 'cancelled' }`、フェイクの `terminate` が呼ばれ、新しい Worker で次の job が完了）
  - `cancel removes queued job`
  - `worker crash marks job error and replaces worker`（フェイクが `error` を dispatch → `status: 'error'`、以降の job は新 Worker で完了）
- [ ] **Step 2: 失敗を確認** — Run: `node --test test/worker-pool.test.js` / Expected: FAIL
- [ ] **Step 3: `WorkerPool`、`engine.mjs`、`engine-worker.js` を実装**
- [ ] **Step 4: 確認** — Run: `npm test` / Expected: PASS（engine と worker 本体はブラウザでの確認を Task 8 で行う）
- [ ] **Step 5: Commit** — `feat(web): add the WASM engine worker and worker pool`

### Task 7: ブラウザ版 `window.api`、ファイル登録、保存、ZIP

**Files:**
- Create: `src/web/zip.mjs`, `src/web/file-registry.mjs`, `src/web/output-store.mjs`, `src/web/convert.mjs`, `src/web/api.js`, `src/web/main.js`
- Test: Create `test/zip.test.js`, `test/output-store.test.js`

**Interfaces:**
- Consumes: Task 3 `resolveOutputName` / `jxlBaseName`、Task 4 の `window.api` 契約、Task 6 `WorkerPool`
- Produces:
  - `zip.mjs`: `export function createZip( entries: { name: string, bytes: Uint8Array }[] ): Blob` — STORE、CRC32、UTF-8 名（汎用ビット 11）、DOS 時刻は生成時刻。
  - `file-registry.mjs`:
    - `registerFiles( files: File[], relativeDirs?: string[] ): { path, size, displayDir }[]` — 仮想パス `web:<連番>/<相対パス>`、`displayDir` は相対ディレクトリ（なければ `''`）。対応拡張子（Task 1 の 3 リスト）以外・`.` 始まりは除外。
    - `filesFromDrop( files: File[], entries: FileSystemEntry[] | null ): Promise<{ path, size, displayDir }[]>` — entries があればそれを再帰読み込み（`readEntries` を空になるまで繰り返す）、なければ files を登録。
    - `getFile( path ): File`
  - `output-store.mjs`:
    - `storeResult( inputPath, bytes ): string` → 出力 ID `out:<連番>`、`discard( ids )`、`download( id )`（`<a download>` で `jxlBaseName( 入力名 ).jxl`）
    - `zipEntries( ids ): { name, bytes }[]` — `resolveOutputName` を `exists` = 既に採用した名前、`conflict: 'rename'` で使い、重複なしの名前を返す。
    - `chooseDirectory(): Promise<string | null>`（`showDirectoryPicker( { mode: 'readwrite' } )`、IDB `jxlpress-web` / store `handles` / key `output` に保存、戻り値はフォルダ名）、`restoreDirectory(): Promise<string | null>`、`ensureDirectoryPermission(): Promise<boolean>`、`writeToDirectory( inputName, bytes, conflict ): Promise<{ status: 'done', output: string } | { status: 'skipped' }>`（存在確認は `getFileHandle( name )` の成否、予約は store 内の Set）
  - `api.js`（`window.api` を設定）: `features = { outputModes: [ 'download', ...( 'showDirectoryPicker' in window ? [ 'folder' ] : [] ) ], threadsOption: false, updateCheck: false, zip: true, revealTitle: 'ダウンロード', revealIcon: '↓', webNotice: true, concurrency: Math.min( 4, Math.max( 1, navigator.hardwareConcurrency - 1 ) ), dropEntries: true }`
    - `appInfo` → `{ name: 'JXLPress Web', version: <package.json の version を Vite define で注入> }`、`checkUpdate` → `{ status: 'none' }`、`findCjxl` → `cjxl.wasm` の取得・コンパイルに成功したら `{ path: 'cjxl.wasm', djxlPath: 'djxl.wasm' }`、失敗で `null`、`defaultOptions` → `DEFAULT_OPTIONS`、`cpus` → `navigator.hardwareConcurrency`、`desktopPath` → `''`
    - `add()` → 一時 `<input type="file" multiple accept="<拡張子>">` をクリックし選択結果を `registerFiles`（キャンセルは `[]`。`cancel` イベント非対応ブラウザでも `focus` 復帰で `[]` を返す）。フォルダは drop で受ける。
    - `expandPaths( paths )` → 登録済みの `{ path, size, displayDir }` を返す。
    - `pathsFromDrop( files, entries )` → `filesFromDrop` の `path` 一覧。
    - `readFile( path )` → `Uint8Array`、`thumbnail( path )` → プール経由（同時実行 4、ネイティブ `MAX_THUMBNAIL_JOBS` と同じ）。
    - `convert( job )` → `outputMode === 'folder'` なら先に `ensureDirectoryPermission()`（false なら `{ status: 'error', message: '出力先フォルダを選択してください。' }`）、Worker で変換、`writeToDirectory`（結果 `revealable: false`）。`download` なら `storeResult`（`revealable: true`）。戻り値は Task 4 / ネイティブ `convert` と同じ形（`inputSize`, `outputSize`, `elapsed`, `log`, `command`, `output`）。
    - `preview( job )` → 専用の 1 Worker プール。新しい要求で前の要求を `cancel`。戻り値はネイティブ `preview` と同じ形（`pngBytes`, `outputSize` = jxl サイズ）。
    - `cancel( ids )`、`reveal( output )` → `download( output )`、`discard`、`saveZip( ids )` → `createZip( zipEntries( ids ) )` を `jxlpress-<YYYYMMDD-HHmmss>.zip` でダウンロード。
    - `open( 'output' )` → `chooseDirectory()` の結果を `[ name ]` で返す（キャンセルは `[]`）。起動時に `restoreDirectory()` を呼べるよう、`initialize` が読む `saved.outputDir` は名前表示のみで、実体は IDB を正とする。
    - `readClipboard()` → 直前の `paste` イベントで受けた画像ファイルを `registerFiles` した `{ paths, fromClipboard: false }`。クリップボード画像のファイル名が `image.png` のときは `clipboard-<連番>.png` に置き換える。
    - `onMenuCommand( callback )` → `keydown` で Cmd/Ctrl+O → `'add'`、Cmd/Ctrl+A → `'select-all'`、Cmd/Ctrl+Backspace または Delete → `'remove-selected'`、Shift+Cmd/Ctrl+Backspace → `'remove-all'`。テキスト入力中（renderer の `TEXT_ENTRY_SELECTOR` と同じ条件）は何もせず既定動作に任せる。`paste` イベントで画像ファイルがあれば保持して `'paste'`。
    - `editPaste` / `editSelectAll` / `addRecent` / `openRelease` → 何もしない Promise。
  - `main.js`: `import './api.js'; import '../renderer/renderer.js';`

- [ ] **Step 1: テストを書く**
  - `test/zip.test.js`: `createZip produces an archive unzip can list`（2 エントリ、うち 1 つは日本語名 → 一時ファイルに書き `unzip -l` の出力に両方の名前とサイズ、`unzip -p` で中身一致。`unzip` がなければ skip）、`crc32 of "123456789" is 0xcbf43926`（`crc32` を named export で公開）。
  - `test/output-store.test.js`（Node で `Blob` は使えるため、DOM に依存しない `zipEntries` と予約ロジックだけをテスト）: `zipEntries renames duplicates`（`a/photo.jpg`, `b/photo.jpg`, `photo.webp` → `photo.jxl`, `photo-1.jxl`, `photo-2.jxl`）、`folder mode without permission refuses`（`ensureDirectoryPermission` をスタブして false → `convert` が `status: 'error'`、Worker を呼ばない。convert 処理は `src/web/convert.mjs` の `export function createConvert( { pool, store } ): ( job ) => Promise<result>` に置き、`api.js` はそれを使う。DOM に触れないので Node でテストできる）。
- [ ] **Step 2: 失敗を確認** — Run: `npm test` / Expected: 新規テストが FAIL
- [ ] **Step 3: 実装**
- [ ] **Step 4: 確認** — Run: `npm test` / Expected: PASS
- [ ] **Step 5: Commit** — `feat(web): implement the browser window.api with downloads, ZIP and folder output`

### Task 8: Vite で組み立ててブラウザで確認

**Files:**
- Create: `vite.config.mjs`
- Modify: `package.json`（devDependency `vite`、scripts `"web:dev": "vite"`, `"web:build": "vite build"`, `"web:preview": "vite preview"`）、`.gitignore`（`dist-web/`）

**Interfaces:**
- Consumes: Task 4〜7 すべて
- Produces: `dist-web/`（`index.html`、JS、`cjxl.wasm`、`djxl.wasm`、`licenses/`）

- [ ] **Step 1: `vite.config.mjs`** — `root: 'src/renderer'`、`base: './'`、`build.outDir: '../../dist-web'`、`worker.format: 'es'`、`define: { __APP_VERSION__: JSON.stringify( pkg.version ) }`。`transformIndexHtml` プラグインで (a) `<script type="module" src="renderer.js">` を `/../web/main.js` 相当のエントリに置換、(b) CSP の `script-src 'self'` を `script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:` に置換、(c) `<title>` を `JXLPress Web` に。`vendor/cjxl/wasm/*.wasm` と `licenses/` を出力へコピー（`?url` import またはビルドフック）。`vendor/cjxl/wasm/` が無い場合は「`npm run build-cjxl-wasm` を実行してください」と表示してビルド失敗。
- [ ] **Step 2: ビルド** — Run: `npm run web:build` / Expected: `dist-web/index.html` と `.wasm` が出力され、`grep -r "http" dist-web/*.html` が GitHub のリンク以外の外部 URL を含まない。
- [ ] **Step 3: ブラウザで確認** — Run: `npm run web:preview`。Chrome で次を確認し、Firefox / Safari でも同じ項目（フォルダ保存以外）を確認:
  - PNG / JPEG / GIF / WebP / AVIF / HEIC / JXL のドロップとフォルダのドロップ、サムネイル表示
  - 変換 → 行の ↓ でダウンロード、「すべて ZIP で保存」で同名が `-1` 付きで入っていること
  - JPEG のみの一覧で Distance / Effort が無効になること、JPEG 変換結果をネイティブ `djxl` で JPEG に戻して元と `cmp` 一致
  - プレビューのスライダー比較、設定変更で再生成
  - 中止、中止後の再変換
  - Cmd/Ctrl+V で画像の貼り付け、Cmd/Ctrl+A、Cmd/Ctrl+Backspace
  - Chrome のみ: 「フォルダに保存」→ フォルダ選択 → 変換 → 同名改名 / 上書き / スキップ、再読み込み後の権限再要求
  - Firefox で「フォルダに保存」が表示されないこと、Chrome で `folder` を選んだ後にそのまま Firefox で開いても `download` になること
  - DevTools の Network に外部オリジンへのリクエストがないこと
- [ ] **Step 4: ネイティブ版が壊れていないことを確認** — Run: `npm test && npm start` で Task 4 Step 4 と同じ確認。
- [ ] **Step 5: Commit** — `feat(web): build the browser version with Vite`

### Task 9: GitHub Pages への配信とドキュメント

**Files:**
- Create: `.github/workflows/pages.yml`
- Modify: `README.md`（「ブラウザ版」節: URL、できること・できないこと（元と同じ場所に保存できない、フォルダ保存は Chrome / Edge のみ、大きな画像はデスクトップ版推奨）、開発手順 `npm run build-cjxl-wasm` / `npm run web:dev`）、`licenses/THIRD_PARTY_NOTICES.txt`（WASM 版 libjxl・giflib・Emscripten ランタイムの記載）

**Interfaces:**
- Consumes: Task 5 のスクリプト、Task 8 の `web:build`

- [ ] **Step 1: ワークフロー** — `on: push: tags: [ 'v*' ]` と `workflow_dispatch`。`env.LIBJXL_TAG` は `release.yml` と同じ値（コメントで両方を揃えるよう明記）。ジョブ: checkout → setup-node（lts/*、npm cache）→ `npm ci` → `npm test` → `actions/cache`（path `vendor/cjxl/wasm`、key `cjxl-wasm-${{ env.LIBJXL_TAG }}-${{ hashFiles( 'scripts/build-cjxl-wasm.sh' ) }}`）→ キャッシュなしなら `bash scripts/build-cjxl-wasm.sh ${{ env.LIBJXL_TAG }}` → `npm run web:build` → `actions/upload-pages-artifact`（`dist-web`）→ `actions/deploy-pages`。`permissions: pages: write, id-token: write, contents: read`。アクションのバージョンは `release.yml` と同じ系列に揃える。
- [ ] **Step 2: 確認** — `workflow_dispatch` で手動実行し、`https://yomotsu.github.io/jxlpress/` で Task 8 Step 3 の Chrome 項目のうち「PNG / JPEG 変換とダウンロード」「HEIC 変換」「プレビュー」を確認。（Pages の有効化はリポジトリ設定で Source = GitHub Actions が必要。ユーザーに依頼する）
- [ ] **Step 3: README とライセンス表記を更新**
- [ ] **Step 4: Commit** — `ci: deploy the browser version to GitHub Pages`
