# ブラウザ版のインストールとオフライン対応 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ブラウザ版をインストール可能にし、オフラインで動かし、オンライン時は新しい版を取り込めるようにする。

**Architecture:** Manifest を追加し、`coi-sw.js` をビルド時にテンプレートから生成して全ファイルを保存（precache）させる。ページ側は既存の更新表示を使い、待機中の新しい Service Worker を押下時に有効化する。

**Tech Stack:** Vite 8 プラグイン、Service Worker（Cache Storage）、node --test。依存追加なし。

**Spec:** `docs/superpowers/specs/2026-12-01-web-offline-design.md`

## Global Constraints

- 登録 URL は `coi-sw.js` のまま。COOP / COEP / CORP の付与、本体の読み切り、本体を持てないステータスの扱いは今の `coi-sw.js` と同じ。
- 開発サーバーでは Service Worker を登録しない（今のまま）。ネイティブ版は変えない。
- 変換中に自動で再読み込みしない。切り替えはユーザーが更新表示を押したときだけ。
- 外部オリジンへのリクエストを増やさない。コードスタイルは既存に合わせる。

## Review Focus

1. **新しい版の公開後** → 次に開いたとき（オンライン）更新表示が出て、押すと新しい版になる。古いキャッシュは消える。Task 3 の確認で固定。
2. **オフラインで開く** → isolated のままスレッド版で変換できる。Task 3 の確認で固定。
3. **保存の途中で失敗**（ネットが切れる等）→ 新しい版は有効にならず、今の版で動き続ける（`cache.addAll` が失敗すれば install が失敗する）。Task 1 のテスト。
4. **初回訪問** → 再読み込み 1 回で isolated（今の挙動を壊さない）。Task 3 の確認。
5. **ファイル一覧の漏れ**（Worker チャンク、wasm-mt、ライセンス、アイコン）→ オフラインで 404 にならない。Task 1 のテスト（一覧に dist-web の全ファイルが入る）。

---

### Task 1: Manifest と Service Worker の生成

**Files:**
- Create: `src/web/service-worker.js`（テンプレート。今の `src/web/public/coi-sw.js` の内容を移し、保存処理を足す）, `src/web/public/manifest.webmanifest`, `src/web/public/icon-192.png`, `src/web/public/icon-512.png`, `src/web/precache.mjs`, `test/precache.test.js`
- Delete: `src/web/public/coi-sw.js`
- Modify: `vite.config.mjs`

**Interfaces:**
- Produces:
```js
// src/web/precache.mjs（Node でテストできる純関数）
export function precacheList( files: string[] ): string[]          // dist-web からの相対パス一覧から、Service Worker 自身（coi-sw.js）を除き、'./'（ページ）を先頭に足して並べ替えたもの
export function cacheVersion( entries: { path: string, bytes: Uint8Array }[] ): string   // 内容とパスから作る短いハッシュ（同じ入力なら同じ値、1 バイト違えば違う値）
export function renderServiceWorker( template: string, { files: string[], version: string } ): string   // テンプレートの `self.__PRECACHE__` と `self.__VERSION__` を置き換える。置き換え先がなければ throw
```
  - テンプレートは `const PRECACHE = self.__PRECACHE__;` と `const VERSION = self.__VERSION__;` を持ち、キャッシュ名は `jxlpress-${ VERSION }`。
  - Vite プラグインの `writeBundle`（全出力の後、ライセンスのコピーの後）で dist-web を走査し、上の関数で `dist-web/coi-sw.js` を書く。
  - Service Worker の動き（設計書どおり）: install で全保存（初回だけ `skipWaiting`。`self.registration.active` があれば待機）、`message` の `'skip-waiting'` で `skipWaiting`、activate で古い `jxlpress-*` を削除して `clients.claim`、fetch は同一オリジンのみ、保存済み（`ignoreSearch: true`）ならそれ、なければネット、ページ遷移で見つからなければ保存済みの `./`、すべての応答に COOP / COEP / CORP。
  - HTML 変換で `<link rel="manifest" href="manifest.webmanifest">` を足す。

- [ ] **Step 1: テスト** `test/precache.test.js`: `precacheList` が `coi-sw.js` を除き `./` を含む、`cacheVersion` が同じ入力で同じ・1 バイト違いで違う、`renderServiceWorker` が置換し、置換先がないと throw。
- [ ] **Step 2:** 失敗を確認。
- [ ] **Step 3:** 実装。
- [ ] **Step 4:** `npm test`、`npm run web:build`（`dist-web/coi-sw.js` に全ファイル一覧と版が入る、`dist-web/manifest.webmanifest` とアイコンがある、`index.html` に manifest のリンク）。
- [ ] **Step 5:** Commit — `feat(web): cache the app for offline use and make it installable`

### Task 2: 更新の表示

**Files:**
- Modify: `src/web/api.js`, `src/renderer/renderer.js`（title が空のときの扱いだけ）
- Create: `src/web/updates.mjs`, `test/updates.test.js`

**Interfaces:**
- Produces:
```js
// src/web/updates.mjs（フェイクの registration でテストする）
export async function checkForWaitingWorker( registration, { timeoutMs = 60000 } = {} ): Promise<boolean>
// registration がなければ false。registration.update() を呼び（失敗は false）、waiting があれば true、installing があれば installed / redundant になるまで待ち（上限 timeoutMs）、waiting になれば true
export function activateWaitingWorker( registration, { serviceWorker, reload } ): boolean
// waiting がなければ false。serviceWorker の 'controllerchange' で reload() を一度だけ呼ぶよう登録し、waiting に 'skip-waiting' を postMessage して true
```
  - api.js: `features.updateCheck` は本番（`! import.meta.env.DEV`）かつ Service Worker が使えるとき true。`checkUpdate()` は `checkForWaitingWorker` が true なら `{ status: 'available', version: '', url: '' }`、そうでなければ `{ status: 'latest' }`。`openRelease()` は `activateWaitingWorker`。
  - renderer.js: 更新表示の title は、`version` と `url` が空なら付けない。

- [ ] **Step 1: テスト** `test/updates.test.js`: 登録なし → false、update が失敗 → false、waiting あり → true、installing が installed → true、installing が redundant → false、上限で false、`activateWaitingWorker` が postMessage し controllerchange で reload を 1 回だけ呼ぶ、waiting なし → false。
- [ ] **Step 2:** 失敗を確認。
- [ ] **Step 3:** 実装。
- [ ] **Step 4:** `npm test`、`npm run web:build`。
- [ ] **Step 5:** Commit — `feat(web): offer new versions of the cached app`

### Task 3（コントローラー）: ブラウザでの確認
- [ ] 設計書の「確認」のとおり（初回保存、オフラインで isolated のまま変換、再ビルド後の更新表示と切り替え、古いキャッシュの削除、変換中に再読み込みしない、Manifest）。公開後に GitHub Pages で同じ確認。
