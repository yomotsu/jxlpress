# JXLPress UI の英語対応 設計

## 目的

画面の言語を日本語と英語に対応させる。対象はアプリ内のメニューと UI（ボタン、ラベル、説明文、ダイアログ、状態表示、エラーメッセージ）。ネイティブ版（Electron）とブラウザ版の両方。

## ゴール

- 言語はシステムの言語に合わせる。日本語なら日本語、それ以外はすべて英語。
- ブラウザ版は `?lang=ja` / `?lang=en` で言語を強制できる（URL の指定がシステムの言語より優先）。
- 対応言語は ja と en の 2 つ。あとから言語を足せる形にする。

## 非ゴール

- README、リリースノート、THIRD_PARTY_NOTICES、ブラウザ版の配信ページ以外の文書の英語化。
- アプリ内での言語切り替え UI（メニューや設定からの切り替え）。
- `cjxl` / `djxl` 自体の出力（もともと英語）の翻訳。
- 日付・数値の書式の地域対応（今の表示のまま）。

## アンチゴール

- ネイティブ版とブラウザ版で翻訳の仕組みや辞書が二重になる。
- 日本語環境での表示が今と変わる（文言・レイアウトとも）。
- 依存パッケージが増える。

## 検討した方式

| 方式 | 内容 | 判断 |
|---|---|---|
| **A. 自前の小さな仕組み** | 共通モジュールに ja / en の辞書と `t( key, params )`。HTML は `data-i18n` 属性を起動時に差し替え | **採用（ユーザー選択）**。依存なし、両版で共有できる |
| B. i18next などのライブラリ | 多機能 | 2 言語・約 150 文言には過剰。Electron と Vite で読み込みを揃える手間 |
| C. 言語ごとに HTML を分ける | 仕組みは単純 | UI の HTML が二重になる。共通 UI の方針に反する |

## 設計（Claude の判断。ユーザーが修正可能）

### 辞書と翻訳関数

- `src/shared/i18n.mjs`（ESM、Node 非依存、トップレベル await なし — Electron main から require(esm) で読むため）。
  - `MESSAGES = { ja: { key: '文言', … }, en: { … } }`。キーは用途がわかる名前（例 `convert.button`, `status.done`, `menu.file.add`）。
  - `resolveLocale( candidates: string[] ): 'ja' | 'en'` — 先頭の候補が `ja` で始まれば `'ja'`、それ以外は `'en'`。
  - `setLocale( locale )` / `getLocale()` と `t( key, params = {} )`。`{name}` 形式の差し込み。キーが無ければ en、それも無ければキー自体を返す（画面が空にならない）。
- 文言は辞書にだけ置く。UI 側のコードやエラー生成コードに日本語を直書きしない。

### 言語の決め方

- ネイティブ版: main が `app.getPreferredSystemLanguages()`（空なら `app.getLocale()`）から `resolveLocale` で決め、メニュー・ダイアログ・About に使う。preload が `window.api.locale` として renderer に渡す。
- ブラウザ版: `src/web/api.js` が `?lang=`（`ja` / `en` 以外は無視）→ `navigator.languages` の順で決め、`window.api.locale` に入れる。
- renderer と About 画面は起動直後（最初の描画前）に `setLocale( window.api.locale )`、`<html lang>` を設定し、`data-i18n` / `data-i18n-title` / `data-i18n-placeholder` / `data-i18n-aria-label` を持つ要素を差し替える。HTML に書いてある日本語は「翻訳が届く前の初期表示」としてそのまま残してよいが、表示される値は必ず辞書から。
- Worker（ブラウザ版の変換エンジン）は、メッセージに `locale` を持たせて受け取り、エラー文言をその言語で作る。

### 対象（棚卸しの結果）

- 共通 UI: `src/renderer/index.html`、`src/renderer/renderer.js`（状態表示、要約、エラー、確認文言、ボタンの title など）。
- About 画面: `src/renderer/about.html` / `about.js`、ウィンドウタイトル。
- ネイティブ版: `src/main/main.js` のメニュー、ウィンドウタイトル、ダイアログ（ファイル選択のフィルタ名を含む）、エラーメッセージ、`update-check.js` の利用者向け文言。
- 共通・ブラウザ版のエラー文言: `src/shared/heif.mjs`, `src/shared/prepare-encode.mjs`, `src/web/*.mjs`（メモリ不足、デコード失敗など）。
- ブラウザ版の説明（`#web-notice`）とページタイトル。
- macOS のアプリメニューで `role` を使っている項目（services, hide など）は Electron／OS の翻訳に任せる。

### 英語の文言

- 英語の文言は Claude が作る。短く、ネイティブアプリの一般的な言い回しに合わせる（例: 変換 → Convert、すべて ZIP で保存 → Save All as ZIP、設定を初期値に戻す → Reset Settings）。ユーザーがレビューして直せるよう、辞書 1 ファイルにまとめる。
- 英語は日本語より長くなりやすい。右パネル（340px）・ツールバー・行のボタンで折り返しや切れがないか確認する。

### テスト

- 辞書: ja と en のキー集合が一致する。`{name}` の差し込み名が両言語で一致する。
- `resolveLocale`: `ja`, `ja-JP` → ja、`en-US`, `fr`, 空 → en。
- 取りこぼし検出: UI のソース（`src/renderer/*.js`, `src/main/*.js`, `src/web/*`, `src/shared/*`）に、辞書とコメント以外で日本語が残っていないことをテストで確認する（HTML の初期表示用の日本語は対象外）。
- 確認: ネイティブ版を日本語・英語の両方で起動して画面とメニューを確認（Electron は `--lang=en` で起動、`app.getPreferredSystemLanguages` が反映されない場合は確認用の環境変数を設ける）。ブラウザ版は `?lang=en` / `?lang=ja` と、ブラウザの言語設定（Playwright の `locale`）で確認。日本語の画面は今とピクセル単位で同じであること。

## ビルダーに任せること

- 辞書キーの命名の細部、ファイル内の並び。
- `data-i18n` 差し替え関数の置き場所（renderer と about で共有する小さな関数）。
- 確認用に言語を強制する方法（ネイティブ版）の具体的な形。
