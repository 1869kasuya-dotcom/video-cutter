# 動画の切り分け（Video Splitter）

長い動画を、1本30MB以下のmp4に自動で分割する無料のWebツールです。
動画は外に送らず、ブラウザの中だけで処理します。インストールは要りません。

- **使う：** https://1869kasuya-dotcom.github.io/video-cutter/
- **動画をAIに学習させるには：** https://1869kasuya-dotcom.github.io/video-cutter/ai.html
- **送れる容量の一覧と手順：** https://1869kasuya-dotcom.github.io/video-cutter/guide.html
- **English:** https://1869kasuya-dotcom.github.io/video-cutter/en.html

長い動画をAIに読み込ませたくて、Claudeと会話しながら作りました。

Split a long video into MP4 parts under 30 MB (or any size), right in your browser. No upload, no watermark. Built in conversation with Claude, to get long videos into AI tools.

## 変えたいとき

| 変えたいもの | 直すファイル |
| --- | --- |
| 日本語の文章 | `index.html`（ツール）、`guide.html`（送れる容量の一覧と手順）、`ai.html`（動画をAIに学習させるには） |
| 作業中に出る文章 | `app.js`（英語は `en.js`） |
| 英語の文章 | `en.html`、`en.js` |
| GmailやAIの上限の数字 | `index.html`、`guide.html`、`ai.html`、`en.html`（確認した日付も直す）、`app.js` の `LIMITS`（1本の上限の選択肢） |
| 色・大きさ・配置 | `style.css` |
| 閲覧数の送り先 | `counter.js` の `PV_URL`（空にすると表示しません） |

## ファイルの役割

| ファイル | 役割 |
| --- | --- |
| `app.js` | 切り分け・保存・通知 |
| `counter.js` | 閲覧数 |
| `sw.js` | 「終わったら知らせる」の通知を出す |
| `mediabunny.js` | 動画を読み書きする部品 |
| `aac-encoder.js` | 音声の変換部品（必要なブラウザでだけ読み込む） |
| `film-first.webp`、`film-last.webp` | 最初の絵の、動く前と動いた後 |
| `film-light.webp`、`film-dark.webp` | 最初の絵の動き（明るい画面用と暗い画面用） |
| `guide-1.webp` 〜 `guide-3.webp` | 使い方ページの画像 |
| `ogp.png`、`ogp-en.png` | LINEやSNSで共有したときの画像 |
| `icon.png` | タブやホーム画面のアイコン |
| `sitemap.xml` | 検索エンジンにページの場所を伝える |

全部を同じ場所に置いて使います。文字コードは、すべてUTF-8です。

## 使っている部品

- [Mediabunny](https://mediabunny.dev)（MPL-2.0）
- @mediabunny/aac-encoder（MPL-2.0。FFmpegを含みます）
