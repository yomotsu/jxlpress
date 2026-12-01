# UI の英語対応 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ネイティブ版とブラウザ版の画面（UI・アプリ内メニュー・ダイアログ・エラー文言）を日本語と英語に対応させる。

**Architecture:** `src/shared/i18n.mjs` に ja / en の辞書と `t()` を置き、Electron main・renderer・About・Web Worker のすべてがこれを使う。言語はネイティブ版が main で OS の言語から決めて preload 経由で renderer に渡し、ブラウザ版は `src/web/api.js` が `?lang=` → ブラウザの言語の順で決める。HTML は `data-i18n*` 属性を起動時に差し替える。

**Tech Stack:** 既存のまま（Electron 45 / Node 24 の require(esm)、Vite 8、node --test）。依存追加なし。

**Spec:** `docs/superpowers/specs/2026-12-01-ui-language-design.md`

## Global Constraints

- 対応言語は `ja` と `en`。日本語環境（`ja` で始まる言語）以外はすべて `en`。
- ブラウザ版は `?lang=ja` / `?lang=en` が最優先。それ以外の値は無視。
- 日本語の表示は今と変えない（文言・レイアウトとも。日本語の画面は変更前とピクセル単位で一致）。
- 依存パッケージを増やさない。翻訳の仕組み・辞書は両版で 1 つ。
- `src/shared/*.mjs` はトップレベル await 禁止（Electron main が require(esm) で読む）。
- 文言は辞書にだけ置く。JS に日本語を直書きしない（HTML 内の初期表示用の日本語は可）。
- `cjxl` / `djxl` の出力、README などの文書は対象外。アプリ内の言語切り替え UI は作らない。
- コードスタイルは既存に合わせる（タブ、Mr.doob スタイル）。
- 英語の例（設計書より）: 変換 → `Convert`、すべて ZIP で保存 → `Save All as ZIP`、設定を初期値に戻す → `Reset Settings`。

## Review Focus

1. **英語で長くなった文言の収まり**（右パネル 340px、ツールバー、行のボタン、プレビューのヘッダー）→ 折り返しても切れたり重なったりしない。Task 5 の英語スクリーンショット確認で固定。
2. **差し込み付きの文言**（件数、サイズ、エラーメッセージの埋め込み）→ 英語でも語順が自然で、値が欠けない。Task 1 のテスト「placeholders match across locales」で固定。
3. **ブラウザ版の `?lang=` の不正値・大文字**（`?lang=EN`, `?lang=fr`, `?lang=`）→ `EN` は en、それ以外はブラウザの言語で決める。Task 2 のテストで固定。
4. **Worker から返るエラー文言**（メモリ不足など）が画面の言語と一致する → Task 4 のテストで固定。
5. **起動直後に日本語が一瞬見えてから英語になる** → 差し替えを最初の描画前（最初の await より前）に行う。Task 2 で固定（英語環境の初回スクリーンショット）。

---

### Task 1: 辞書と翻訳関数

**Files:**
- Create: `src/shared/i18n.mjs`, `test/i18n.test.js`

**Interfaces:**
- Produces:
```js
export const LOCALES = [ 'ja', 'en' ];
export function resolveLocale( candidates: string[] ): 'ja' | 'en'   // 先頭の候補が 'ja' で始まれば 'ja'（大文字小文字は無視）、それ以外・空は 'en'
export function setLocale( locale: 'ja' | 'en' ): void            // LOCALES 外は 'en'
export function getLocale(): 'ja' | 'en'                            // 既定 'ja'
export function t( key: string, params?: Record<string, string | number> ): string
// {name} を params で置換。現在の言語にキーがなければ en、それも無ければ key を返す
export const MESSAGES: { ja: Record<string, string>, en: Record<string, string> }
```
  - このタスクでは辞書の中身は空でもよい（後続タスクが自分の文言を足す）。テストが中身を検査するので、テスト用に最低 2 キー（差し込みあり・なし）を入れる。

- [ ] **Step 1: テストを書く**（`test/i18n.test.js`）
  - `resolveLocale`: `[ 'ja' ]`, `[ 'ja-JP', 'en' ]`, `[ 'JA' ]` → `'ja'`; `[ 'en-US' ]`, `[ 'fr', 'ja' ]`, `[]`, `[ '' ]` → `'en'`。
  - `t` の置換・フォールバック（en のみにあるキー → en を返す、どちらにもない → キー自体）。
  - `locales have the same keys`: `Object.keys( MESSAGES.ja ).sort()` と en が一致。
  - `placeholders match across locales`: 各キーで `{name}` の集合が ja と en で一致。
- [ ] **Step 2: 失敗を確認** — `node --test test/i18n.test.js` → FAIL（モジュールなし）
- [ ] **Step 3: 実装**
- [ ] **Step 4: 確認** — `npm test` → PASS
- [ ] **Step 5: Commit** — `feat: add the i18n dictionary module`

### Task 2: 言語の決定と renderer / About の差し替え

**Files:**
- Create: `src/renderer/i18n-dom.mjs`, `test/i18n-dom.test.js`, `test/web-locale.test.js`
- Modify: `src/renderer/index.html`, `src/renderer/renderer.js`, `src/renderer/about.html`, `src/renderer/about.js`, `src/main/preload.js`, `src/main/about-preload.js`, `src/main/main.js`（言語の決定と preload への受け渡しのみ。メニュー等は Task 3）, `src/web/api.js`, `src/shared/i18n.mjs`（辞書に文言を追加）

**Interfaces:**
- Consumes: Task 1 の全 export
- Produces:
  - `window.api.locale: 'ja' | 'en'`（ネイティブは preload、ブラウザは api.js。About 用 preload も同じ値を出す）
  - `src/renderer/i18n-dom.mjs`: `export function applyTranslations( root: ParentNode ): void` — `[data-i18n]` の textContent、`[data-i18n-title]` の title、`[data-i18n-placeholder]` の placeholder、`[data-i18n-aria-label]` の aria-label を `t()` で置き換える。
  - `src/web/locale.mjs`: `export function webLocale( search: string, languages: readonly string[] ): 'ja' | 'en'` — `?lang=` が `ja` / `en`（大文字小文字無視）ならそれ、それ以外は `resolveLocale( languages )`。
  - main: 言語は環境変数 `JXLPRESS_LANG`（`ja` / `en`、確認用）→ `app.getPreferredSystemLanguages()` → `app.getLocale()` の順で決め、`ipc 'app:info'` の戻り値に `locale` を足す。preload は同期で必要なので、`additionalArguments: [ '--jxlpress-locale=<ja|en>' ]` で BrowserWindow に渡し、preload が `process.argv` から読む（sandbox の preload でも `process.argv` は使える）。

- [ ] **Step 1: テストを書く**
  - `test/web-locale.test.js`: `webLocale( '?lang=en', [ 'ja-JP' ] ) === 'en'`; `( '?lang=EN', [ 'ja' ] ) === 'en'`; `( '?lang=fr', [ 'ja-JP' ] ) === 'ja'`; `( '?lang=', [ 'en-US' ] ) === 'en'`; `( '', [ 'ja' ] ) === 'ja'`; `( '', [] ) === 'en'`。
  - `test/i18n-dom.test.js`: 最小のフェイク DOM（`querySelectorAll` が属性セレクタごとに要素配列を返すオブジェクト）で、4 種類の属性が en の文言に置き換わる。
- [ ] **Step 2: 失敗を確認**
- [ ] **Step 3: 実装**
  - `index.html` / `about.html` の表示文言すべてに `data-i18n*` を付け、辞書に ja（今の文言そのまま）と en を足す。日本語の HTML 文言は初期表示として残す。
  - `renderer.js` / `about.js` の日本語文字列（状態ラベル、要約、エラー、確認文言、title、`showTransientSummary` の文言など）をすべて `t()` に置き換える。
  - renderer / about は、最初の await より前に `setLocale( window.api.locale )`、`document.documentElement.lang = locale`、`applyTranslations( document )`。
  - ブラウザ版の `features.revealTitle` は `t( 'row.download' )` 相当にする（api.js は自分で `setLocale( webLocale( location.search, navigator.languages ) )` してから features を作る）。
  - ページタイトル: ネイティブは `JXLPress`、ブラウザ版は `JXLPress Web`（両言語共通、変更なし）。
- [ ] **Step 4: 確認** — `npm test` → PASS
- [ ] **Step 5: Commit** — `feat: translate the main window and About into English`

### Task 3: ネイティブ版のメニューとダイアログ

**Files:**
- Modify: `src/main/main.js`, `src/main/update-check.js`（利用者向け文言があれば）, `src/shared/i18n.mjs`

**Interfaces:**
- Consumes: Task 1、Task 2 で main が決めた言語（main 起動時に `setLocale` 済み）

- [ ] **Step 1: 実装** — `main.js` のメニュー（ファイル、編集、ウィンドウ、ヘルプ、macOS のアプリメニュー、Windows の追加メニュー「ファイルを選択…」「フォルダを選択…」、最近使った項目の「（なし）」「履歴を消去」）、About ウィンドウのタイトル、ダイアログ（ファイル選択のフィルタ名を含む）、`convert` / `preview` のエラー文言（「cjxl が見つかりません。」など）を `t()` に置き換える。`role` を使う項目のラベルは Electron に任せる（label を付けていない役割はそのまま）。
- [ ] **Step 2: 確認** — `npm test` → PASS。メニュー表示の確認は Task 5（コントローラー）。
- [ ] **Step 3: Commit** — `feat: translate the native menus and dialogs into English`

### Task 4: 変換エラーの文言（共有モジュールと Worker）

**Files:**
- Modify: `src/shared/heif.mjs`, `src/shared/prepare-encode.mjs`, `src/web/engine-jobs.mjs`, `src/web/engine-worker.js`, `src/web/worker-pool.mjs`, `src/web/api.js`, `src/shared/i18n.mjs`
- Test: `test/engine.test.js`, `test/worker-pool.test.js`, `test/prepare-encode.test.js`

**Interfaces:**
- Consumes: Task 1
- Produces: Worker への要求メッセージに `locale: 'ja' | 'en'` を追加（api.js が付ける）。`engine-jobs.mjs` の `handleMessage` は処理前に `setLocale( message.locale )`。`engine-worker.js` と `worker-pool.mjs` のメモリ不足・エンジン停止の文言は `t()` から作る（重複していた `MEMORY_ERROR_MESSAGE` は辞書キー 1 つにまとまる）。`worker-pool.mjs` は main thread 側なので api.js が設定した言語を使う。

- [ ] **Step 1: テストを書く／更新**
  - `test/prepare-encode.test.js`: 既存の「HEIC のデコードに失敗しました」テストは `setLocale( 'ja' )` を明示。追加: `setLocale( 'en' )` で失敗メッセージが `Failed to decode HEIC: ` で始まる（英語文言はこの形にする）。
  - `test/worker-pool.test.js`: メモリ不足の error イベントで、`setLocale( 'en' )` 時は英語の文言、`'ja'` 時は今の文言。
  - `test/engine.test.js`（WASM がある場合）: `handleMessage( { type: 'convert', locale: 'en', … } )` の instantiate メモリ不足が英語の文言。
- [ ] **Step 2: 失敗を確認**
- [ ] **Step 3: 実装** — 上記ファイルの日本語文言をすべて `t()` に置き換え、辞書に ja（今の文言）/ en を足す。
- [ ] **Step 4: 確認** — `npm test` → PASS
- [ ] **Step 5: Commit** — `feat: translate conversion error messages`

### Task 5: 取りこぼし検出と画面確認

**Files:**
- Create: `test/no-hardcoded-japanese.test.js`

- [ ] **Step 1: テストを書く** — `src/renderer/*.js`, `src/renderer/*.mjs`, `src/main/*.js`, `src/web/*.js`, `src/web/*.mjs`, `src/shared/*.mjs`（`src/shared/i18n.mjs` を除く）から、コメント（`//` 行末まで、`/* */`）を除いたうえで日本語（ひらがな・カタカナ・漢字）が含まれていないことを確認する。見つかったらファイル名と行を失敗メッセージに出す。
- [ ] **Step 2: 確認** — `npm test` → PASS（残っていれば該当箇所を `t()` に移す）
- [ ] **Step 3: Commit** — `test: guard against hard-coded Japanese UI text`
- [ ] **Step 4（コントローラー）: 画面確認**
  - ネイティブ版: `JXLPRESS_LANG=ja` と `JXLPRESS_LANG=en` で起動し、メインウィンドウ（詳細オプションを開いた状態を含む）、変換後の行、プレビュー、About をスクリーンショット。日本語は変更前とピクセル一致。英語は切れ・重なりがないこと。メニューは main から `Menu.getApplicationMenu()` のラベルを取得して確認。
  - ブラウザ版: `?lang=en`、`?lang=ja`、Playwright の `locale: 'en-US'` / `'ja-JP'`（`?lang` なし）で同様に確認。英語で起動したとき、最初のスクリーンショットに日本語が出ないこと。
