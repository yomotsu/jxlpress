# ブラウザ版のマルチスレッド化 設計

## 目的

ブラウザ版（GitHub Pages）の変換を、デスクトップ版に近い速さにする。差の大部分はマルチスレッドの有無なので、配信先は GitHub Pages のまま、WASM をスレッド対応にする。

## 試作で分かったこと（2026-12-01、3000px の写真）

| 変換 | 今（1 スレッド） | スレッド 4 | スレッド 8 | デスクトップ版 |
|---|---|---|---|---|
| 非可逆（既定） | Chromium 3.22 秒 / WebKit 3.60 秒 | 1.13 / 1.49 | 0.97 / 1.45 | 0.94 |
| ロスレス | 7.52 / 7.71 | 2.55 / 2.55 | 2.49 / 2.32 | 1.47 |
| JPEG 再圧縮 | 0.30 / 0.42 | 0.32 / 0.30 | 0.44 / 0.29 | 0.11 |

- libjxl を `JPEGXL_ENABLE_WASM_THREADS=ON`（`-pthread`）でビルドすれば動く。出力サイズは 1 スレッドと同じ。モジュール起動は約 0.04 秒。
- ヘッダーを付けないサーバー（GitHub Pages と同条件）でも、自作の Service Worker が COOP / COEP を付け足せば `crossOriginIsolated` になり、Chromium と WebKit でスレッドが使える。初回は 1 回の再読み込みが必要。
- スレッド版の Emscripten グルーは、補助スレッドを `new Worker( new URL( 'cjxl.js', import.meta.url ) )` で自分のファイル名から起動する。出力後にファイル名を変えると壊れる。
- Firefox とメモリ使用量は未確認。

## ゴール

- `crossOriginIsolated` が得られるブラウザでは、スレッド版 WASM で変換・プレビューする。
- 得られない環境（Service Worker が使えない等）では、今の 1 スレッド版で今までどおり動く。
- 出力は今と同じ（同じ libjxl、同じ引数、スレッド数以外）。

## 非ゴール

- 配信先の変更（GitHub Pages のまま）。
- ネイティブ版の変更。
- Relaxed SIMD など、スレッド以外の高速化。

## アンチゴール

- 再読み込みが繰り返される、または Service Worker の不具合でページが開けなくなる。
- スレッドが使えない環境でブラウザ版が動かなくなる。
- 外部オリジンへのリクエストが増える（Service Worker も自作し、外部スクリプトを読まない）。

## 検討した方式

| 方式 | 判断 |
|---|---|
| **GitHub Pages + 自作 Service Worker で COOP / COEP を付ける + スレッド版 WASM** | **採用（ユーザー選択: GitHub Pages のまま）** |
| ヘッダーを設定できる配信先（Cloudflare Pages など）へ移す | 不採用。配信先を変えたくない |
| `coi-serviceworker` などの既製スクリプト | 不採用。外部コードを読み込まない方針。必要な処理は 20 行程度 |
| Relaxed SIMD | 効果が小さい（数 %）。今回は対象外 |

## 設計（Claude の判断。ユーザーが修正可能）

### WASM を 2 種類
- 今の 1 スレッド版（`vendor/cjxl/wasm/`）はそのまま。
- スレッド版を `vendor/cjxl/wasm-mt/` に出力する。グルーのファイル名は Emscripten の出力名（`cjxl.js` / `djxl.js`）を変えない。
- `scripts/build-cjxl-wasm.sh` が両方をビルドする（`-DJPEGXL_ENABLE_WASM_THREADS` だけが違う別ビルドディレクトリ。giflib もスレッド版は `-pthread` で別ビルド）。CI のキャッシュは両方のディレクトリを対象にする。

### Service Worker
- `src/web/public/coi-sw.js`（publicDir なのでブラウザ版にだけ入る）。同一オリジンの応答に `Cross-Origin-Opener-Policy: same-origin`、`Cross-Origin-Embedder-Policy: require-corp`、`Cross-Origin-Resource-Policy: same-origin` を付ける。`install` で `skipWaiting`、`activate` で `clients.claim`。
- `src/web/api.js` の最初で、`crossOriginIsolated` でなく、Service Worker が使え、このタブでまだ再読み込みしていなければ（`sessionStorage` の印で判定）、登録して準備できたら 1 回だけ再読み込みする。再読み込みしても `crossOriginIsolated` にならなければ、そのまま 1 スレッド版で続ける（ループしない）。
- 再読み込みは、ページが表示される前（翻訳前に隠れている間）に起きるようにする。

### エンジンの選択と並列の仕方
- `crossOriginIsolated` ならスレッド版、そうでなければ 1 スレッド版を Worker で読み込む。
- スレッド版の `cjxl` / `djxl` には `--num_threads=<N>` を渡す（1 スレッド版は今どおり `0`）。
- 変換の並列は「同時に変換するファイル数 × 1 ファイルあたりのスレッド数」で配分する。目安は 2 ファイル × `floor( コア数 / 2 )`（上限 8）スレッド。実装時にブラウザで測って決める。プレビューは 1 ファイル × 同じスレッド数。サムネイルは今のまま。

### 説明文
- ブラウザ版の説明「デスクトップ版は 2〜5 倍速く変換できます。」は、実装後にブラウザで測り直し、数字を直すか、差が小さければ文を削る（ユーザーに確認）。

### 確認
- ローカルで、ヘッダーなしのサーバー（GitHub Pages と同条件）で Chromium / WebKit: 初回の 1 回の再読み込み、`crossOriginIsolated`、変換結果が 1 スレッド版とバイト一致（ロスレスと JPEG）、速さ、エラーなし、外部リクエストなし。
- Service Worker を無効にした状態で、1 スレッド版で動くこと。
- 公開後に GitHub Pages 上で同じ確認。

## ビルダーに任せること
- Vite でスレッド版グルーの補助 Worker（`new Worker( new URL( 'cjxl.js', import.meta.url ) )`）を正しく出力させる方法。
- 並列とスレッド数の具体的な値。
- Service Worker のキャッシュの扱い（キャッシュはしない。ヘッダーを付けるだけ）の細部。
