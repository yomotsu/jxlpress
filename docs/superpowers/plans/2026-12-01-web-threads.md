# ブラウザ版のマルチスレッド化 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** GitHub Pages のまま、ブラウザ版の変換をスレッド対応 WASM で速くする（使えない環境では今の 1 スレッド版）。

**Architecture:** スレッド版 WASM を `vendor/cjxl/wasm-mt/` に追加でビルドする。自作 Service Worker（`coi-sw.js`）が COOP / COEP を付けて `crossOriginIsolated` にし、Worker は isolated ならスレッド版、そうでなければ 1 スレッド版を読む。スレッド数は Worker への要求で渡す。

**Tech Stack:** Emscripten（emsdk 7.0.1、`-pthread`）、Vite 8、Service Worker、node --test。依存追加なし。

**Spec:** `docs/superpowers/specs/2026-12-01-web-threads-design.md`

## Global Constraints

- 配信先は GitHub Pages のまま。外部スクリプト・外部オリジンへのリクエストを増やさない（Service Worker は自作）。
- ネイティブ版は変えない。
- スレッド版グルーのファイル名は Emscripten の出力名 `cjxl.js` / `djxl.js` のまま（補助スレッドが自分の名前で起動するため）。
- `crossOriginIsolated` が得られない環境では、今の 1 スレッド版（`vendor/cjxl/wasm/`、`--num_threads=0`）で今までどおり動く。
- 再読み込みは 1 タブにつき最大 1 回（`sessionStorage` の印）。ループしない。
- 出力は 1 スレッド版とバイト一致（ロスレス・JPEG 再圧縮）。
- コードスタイルは既存に合わせる（タブ、Mr.doob スタイル）。

## Review Focus

1. **Service Worker の登録に失敗・無効**（Firefox のプライベートウィンドウなど）→ 1 スレッド版で普通に動き、再読み込みもしない。Task 3 のテスト「falls back when service workers are unavailable」で固定。
2. **再読み込みしても isolated にならない** → 2 回目は再読み込みせず 1 スレッド版で続ける。Task 3 のテスト「does not reload twice」で固定。
3. **スレッド版でのキャンセル**（変換中に中止）→ Worker の terminate で補助スレッドも止まり、次の変換が動く。Task 4 のブラウザ確認で固定。
4. **コア数が少ない端末**（`hardwareConcurrency` 1〜2）→ スレッド数 1 以上、並列 1 以上。Task 2 のテスト「threadPlan on small machines」で固定。
5. **スレッド版でのメモリ不足** → 今と同じメモリ不足の文言でエラーになり、残りは続く。Task 4 で巨大画像を 1 枚試す。

---

### Task 1: スレッド版 WASM のビルド

**Files:**
- Modify: `scripts/build-cjxl-wasm.sh`, `.github/workflows/pages.yml`, `vite.config.mjs`

**Interfaces:**
- Produces: `vendor/cjxl/wasm-mt/cjxl.js`, `cjxl.wasm`, `djxl.js`, `djxl.wasm`, `package.json`（`{"type":"module"}`、Node から ESM として読むため）。既存の `vendor/cjxl/wasm/` は変えない。

- [ ] **Step 1:** `build-cjxl-wasm.sh` で、既存の 1 スレッドビルドに加えてスレッド版を別ディレクトリ（`build-$tag-mt`）でビルドする。違いは `-DJPEGXL_ENABLE_WASM_THREADS=ON` と、giflib を `-pthread` で別ビルド（`giflib-wasm-mt`）することだけ。リンクフラグは同じ。出力名は変えずに `vendor/cjxl/wasm-mt/` へコピーし、`package.json` を置く。最後の確認で `node` からスレッド版を読み、`callMain( [ '--version' ] )` を表示。
- [ ] **Step 2:** `vite.config.mjs` の必須ファイル確認に `wasm-mt/` の 4 ファイルを足す。
- [ ] **Step 3:** `pages.yml` のキャッシュ `path` に `vendor/cjxl/wasm-mt` を足す（キーはスクリプトのハッシュを含むので自動で無効化される）。
- [ ] **Step 4:** 確認 — `bash -n scripts/build-cjxl-wasm.sh`、`npm test`。ビルドの実行はコントローラー。
- [ ] **Step 5:** Commit — `build: also build a multithreaded WebAssembly engine`

### Task 2: エンジンの選択とスレッド数

**Files:**
- Create: `src/web/thread-plan.mjs`, `test/thread-plan.test.js`
- Modify: `src/web/engine.mjs`, `src/web/engine-jobs.mjs`, `src/web/engine-worker.js`, `src/web/api.js`, `test/engine.test.js`

**Interfaces:**
- Produces:
```js
// src/web/thread-plan.mjs
export function threadPlan( cores: number, isolated: boolean ): { concurrency: number, threads: number }
// isolated でなければ { concurrency: min( 4, max( 1, cores - 1 ) ), threads: 0 }（今と同じ）
// isolated なら concurrency = cores >= 4 ? 2 : 1、threads = max( 1, min( 8, floor( cores / concurrency ) ) )
```
  - Worker への convert / preview 要求に `threads: number` を追加（api.js が `threadPlan` の値を入れる）。サムネイルは `0`。
  - `engine.mjs` の `--num_threads` 強制は、`runTool( name, args, files, outputs, { threads = 0 } = {} )` で渡された値にする（今の `singleThreadArgs` を `threadArgs( args, threads )` にし、engine-jobs.mjs の重複定義は engine.mjs から export したものを使う）。
  - `engine-worker.js` は `self.crossOriginIsolated` ならスレッド版（`../../vendor/cjxl/wasm-mt/cjxl.js` と `?url` の wasm）、そうでなければ今の 1 スレッド版を使う。両方を静的 import し、選ぶだけにする（Vite がスレッド版グルー内の `new Worker( new URL( 'cjxl.js', import.meta.url ) )` を出力できること。できない場合は報告してコントローラーと相談）。

- [ ] **Step 1: テスト** — `test/thread-plan.test.js`: `threadPlan( 8, false )` → `{ concurrency: 4, threads: 0 }`; `( 8, true )` → `{ 2, 4 }`; `( 16, true )` → `{ 2, 8 }`; `threadPlan on small machines`: `( 1, true )` → `{ 1, 1 }`, `( 2, true )` → `{ 1, 2 }`, `( 1, false )` → `{ 1, 0 }`, `( undefined, true )` は cores を 2 とみなす。`test/engine.test.js` に、`runTool` へ `{ threads: 4 }` を渡すと引数が `--num_threads=4` になること（フェイク factory で callMain の引数を記録）。
- [ ] **Step 2:** 失敗を確認。
- [ ] **Step 3:** 実装。
- [ ] **Step 4:** `npm test`、`npm run web:build` が通る（スレッド版 WASM はコントローラーがビルド済みのものを使う）。
- [ ] **Step 5:** Commit — `feat(web): pick the multithreaded engine when the page is cross-origin isolated`

### Task 3: Service Worker で cross-origin isolation

**Files:**
- Create: `src/web/public/coi-sw.js`, `src/web/isolation.mjs`, `test/isolation.test.js`
- Modify: `src/web/api.js`

**Interfaces:**
- Produces:
```js
// src/web/isolation.mjs
// 戻り値: 'isolated'（すでに isolated）| 'reloading'（登録して再読み込みした）| 'unavailable'（使えないので 1 スレッドで続ける）
export async function ensureIsolation( { isolated, serviceWorker, storage, reload, scriptUrl } ): Promise<string>
```
  - `isolated` が true → `'isolated'`。`serviceWorker` がない、`storage` に印（キー `jxlpress-coi-reloaded`）がある、または登録が失敗 → `'unavailable'`（印は消す）。それ以外は `serviceWorker.register( scriptUrl )`、`serviceWorker.ready` を待ち、印を付けて `reload()`、`'reloading'`。isolated になったら印は消す。
  - `coi-sw.js`: 設計書のとおり。同一オリジンの応答だけヘッダーを付ける。`status === 0`（opaque）の応答はそのまま返す。キャッシュはしない。
  - `api.js` の最初（`setLocale` の前）で `await ensureIsolation( { isolated: crossOriginIsolated, serviceWorker: navigator.serviceWorker, storage: sessionStorage, reload: () => location.reload(), scriptUrl: new URL( 'coi-sw.js', document.baseURI ) } )`。`'reloading'` ならそれ以降の初期化を止める（ページは隠れたまま再読み込みされる）。`sessionStorage` へのアクセスは try/catch。

- [ ] **Step 1: テスト** — `test/isolation.test.js`（フェイクの serviceWorker / storage / reload）: `returns isolated without registering`、`registers, marks and reloads once`、`does not reload twice`（印あり → `'unavailable'`、reload 呼ばれない、印は消える）、`falls back when service workers are unavailable`（serviceWorker なし、register が reject の両方）。
- [ ] **Step 2:** 失敗を確認。
- [ ] **Step 3:** 実装。
- [ ] **Step 4:** `npm test`、`npm run web:build`（`dist-web/coi-sw.js` があること）。
- [ ] **Step 5:** Commit — `feat(web): make the page cross-origin isolated with a service worker`

### Task 4（コントローラー）: ブラウザでの確認と説明文

- [ ] ヘッダーなしのローカルサーバーで `dist-web` を配信し、Chromium / WebKit で: 初回 1 回だけ再読み込み → `crossOriginIsolated === true`、全形式の変換、JPEG のバイト一致、ZIP、プレビュー、中止と再変換、エラーなし、外部リクエストなし、3000px の写真で速さを計測。
- [ ] Service Worker を無効（Playwright の `serviceWorkers: 'block'`）にして、1 スレッド版で動き、再読み込みが起きないこと。
- [ ] 巨大画像 1 枚でメモリ不足の扱いを確認。
- [ ] 測定結果をもとに説明文「デスクトップ版は 2〜5 倍速く変換できます。」の扱いをユーザーに確認して直す。
- [ ] 公開後、GitHub Pages 上で同じ確認。
