# ブラウザ版のインストールとオフライン対応 設計

## 目的

ブラウザ版をアプリのようにインストールし、ネットがなくても使えるようにする。オンラインで開いたときに新しい版が公開されていれば、それを取り込む。

## ゴール

- Web App Manifest を追加し、Chrome / Edge でインストール、Safari で「Dock に追加」「ホーム画面に追加」ができる。
- 一度開いたあとは、オフラインでもページが開き、変換できる（スレッド版・1 スレッド版とも）。
- オンラインで開いたとき新しい版があれば裏で取得し、取得が終わったら「新しいバージョンがあります」を表示する。押すと再読み込みして新しい版になる（ユーザー決定: 案 B）。
- 古い版の保存分は、新しい版への切り替え時に消す。

## 非ゴール

- ネイティブ版の変更。
- Firefox デスクトップのインストール（ブラウザ側に機能がない。オフライン利用はできる）。
- 変換結果や一覧のオフライン保存（今までどおりページを閉じれば消える）。
- 自動での再読み込み（案 C）。

## アンチゴール

- 新しい版を公開しても、いつまでも古い版のまま更新されない。
- 変換中に勝手に再読み込みされる。
- オフライン時にスレッド版のヘッダーが付かず、遅い 1 スレッド版になる、または動かない。
- 開発サーバーに Service Worker が残る（今までどおり dev では登録しない）。

## 設計（Claude の判断。ユーザーが修正可能）

### Manifest
- `src/web/public/manifest.webmanifest`: `name` `JXLPress Web`、`short_name` `JXLPress`、`start_url` `./`、`scope` `./`、`display` `standalone`、`background_color` / `theme_color` は既存の配色、アイコンは `build/icon.png` から作る 192px と 512px の PNG（`src/web/public/` に置く）。
- `vite.config.mjs` の HTML 変換で `<link rel="manifest" href="manifest.webmanifest">` を追加する（ブラウザ版だけ）。

### Service Worker（`coi-sw.js` をビルド時に生成）
- 今の `src/web/public/coi-sw.js` を、テンプレート `src/web/service-worker.js` に移す。ビルド時に Vite プラグインが、出力の全ファイル一覧（Service Worker 自身を除く）と、ファイル内容から作った版の印（ハッシュ）を埋め込み、`dist-web/coi-sw.js` として書き出す。登録 URL は今と同じ `coi-sw.js`（既存の利用者もそのまま更新される）。
- `install`: 一覧のファイルをすべて `jxlpress-<印>` のキャッシュに保存する（`cache: 'reload'` で取得）。初回（制御している Service Worker がないとき）はすぐ有効化する。更新時は待機し、ページからの合図（`postMessage( 'skip-waiting' )`）で有効化する。
- `activate`: `jxlpress-` で始まる古いキャッシュを消し、`clients.claim()`。
- `fetch`（同一オリジンのみ）: 保存済みならそこから返し、なければネットから取得する。どちらの場合も COOP / COEP / CORP を付ける（今の処理を引き継ぐ。本体は読み切って返す、本体を持てないステータスは null）。ページ遷移は `index.html` を返す。照合はクエリを無視する（スレッド版グルーの `?v=`）。

### 更新の表示（`src/web/api.js`）
- `features.updateCheck` を true にし、既存の右下の更新表示（`update.available`）を使う。
- `checkUpdate()`: Service Worker の登録があれば `registration.update()` を呼び、新しい版のインストールが終わる（待機状態になる）まで待って `{ status: 'available', version: '', url: '' }` を返す。新しい版がない・オフライン・失敗なら `{ status: 'latest' }`。待ち時間の上限は 60 秒。
- `openRelease()`: 待機中の Service Worker に `skip-waiting` を送り、`controllerchange` で `location.reload()`。
- renderer の更新表示の title（`update.title`）は、ブラウザ版では版番号と URL が空なので出さない（空のときは title を付けない）。

### 確認
- ローカルのヘッダーなしサーバー（`/jxlpress/`）で Chromium / WebKit: 初回で全ファイルが保存されること、オフライン（Playwright の `setOffline`）で開けて isolated のまま変換・ZIP・プレビューができること、ファイルを変えて再ビルドしたあと開くと「新しいバージョンがあります」が出て、押すと新しい版になり古いキャッシュが消えること、変換中に勝手に再読み込みされないこと。
- Chrome でインストール可能と判定されること（Manifest が読めること）。
- 公開後に GitHub Pages 上で同じ確認。

## ビルダーに任せること
- 版の印の作り方（全ファイル内容のハッシュなど）。
- テンプレートへの一覧の埋め込み方。
- アイコン画像の作り方（magick / sips）。
