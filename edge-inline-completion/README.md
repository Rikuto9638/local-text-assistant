# Edge Inline Completion (開発用)

Edge で入力中のテキストの続きを、ローカル AI モデルに書かせて**ゴーストテキスト (灰色)** で見せる拡張機能です。

- **Tab**: 候補を実際の入力として確定
- **Esc**: 候補を破棄し、進行中の生成もアプリ側で打ち切る

補完候補は原則としてリポジトリルートの [Local Text Assistant](../README.md) (Electron アプリ) から受け取ります。アプリがモデルのロード・推論パラメータ・プロンプトを所有し、この拡張機能は**入力を集めて渡し、返ってきた候補を描画するだけ**です。

このフォルダは `local-text-assistant` (pnpm ワークスペース) とは独立しており、依存パッケージのインストールは不要です (Node.js 20+ のみ使用)。

---

## 全体像: 入力はどこから来て、出力はどこへ行くか

```
                 ┌─────────────────────── Edge ───────────────────────┐
 ①入力を検知     │                                                    │
 ②材料を収集     │  content.js ──③── background.js                    │
 ⑧候補を描画     │      ▲                    │                        │
                 │      └────────⑦──────────┘                        │
                 └──────────────────────┬─────────────────────────────┘
                                        │ ④ Native Messaging
                                        │   (stdio / 4 バイト長さ + JSON)
                            ┌───────────▼────────────┐
                            │  native-host/host.js   │  ← 中継のみ。推論もプロンプト構築もしない
                            └───────────┬────────────┘
                                        │ ⑤ 名前付きパイプ
                                        │   \\.\pipe\local-text-assistant.inline-completion.v1
                                        │   (Content-Length + JSON-RPC 2.0)
              ┌─────────────────────────▼──────────────────────────┐
              │  Local Text Assistant (Electron メインプロセス)     │
              │  ⑥ プロンプト構築 → Foundry Local SDK → モデル推論 │
              └────────────────────────────────────────────────────┘
```

| 段  | 担い手                                     | やること                                                                             |
| --- | ------------------------------------------ | ------------------------------------------------------------------------------------ |
| ①   | `content.js`                               | `input` イベントを 400ms デバウンスし、キャレットが末尾かを確認                      |
| ②   | `content.js`                               | 入力済みテキストとページの文脈を抽出 (下記「入力として何を渡すか」)                  |
| ③   | `content.js`                               | `chrome.runtime.sendMessage` で service worker へ                                    |
| ④   | `background.js`                            | `connectNative` でネイティブホストへ転送。リクエスト ID の対応付けとタイムアウト管理 |
| ⑤   | `host.js`                                  | JSON-RPC `completion.complete` としてアプリへ転送                                    |
| ⑥   | アプリ                                     | プロンプトを組み、ロード済みモデルで推論し、**候補の配列**を返す                     |
| ⑦   | `host.js` → `background.js` → `content.js` | 候補を逆順に返す                                                                     |
| ⑧   | `content.js`                               | 先頭候補をゴーストテキストとして描画。Tab で確定                                     |

重要なのは **⑥だけがモデルに触る**という点です。ホストと拡張機能はプロンプトを一切組み立てません。プロンプトの文面・温度などの推論パラメータ・使用モデルはすべてアプリ側の設定 (ホーム画面の推論パラメータ、プロフィール) に従います。

---

## 入力として何を渡すか

`content.js` がフィールドごとに集める材料です。いずれも長さ上限で切り詰めてから送ります。

| 項目                 | 取得元                                                                                            | 上限                                    |
| -------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `text.before`        | `input`/`textarea` の `value`、`contenteditable` の `innerText`                                   | なし                                    |
| `text.after`         | 現状は常に空文字 (候補はキャレットが末尾のときだけ出すため)                                       | —                                       |
| `context.url`        | `location.href`                                                                                   | なし                                    |
| `context.title`      | `document.title`                                                                                  | なし                                    |
| `context.field`      | タグ名・`type`・`name`・`id`・ラベル (`label[for]` / 包含 `label` / `aria-label` / `placeholder`) | ラベルは 200 文字                       |
| `context.nearbyHtml` | フィールドを含む直近の `form` / `section` / `article` / `main` / `fieldset` の `outerHTML`        | 3,000 文字                              |
| `context.pageText`   | `document.body.innerText`                                                                         | 2,000 文字                              |
| `context.scripts`    | 外部スクリプトの `src` 一覧、インラインスクリプトの抜粋                                           | 外部 10 件 / インライン 5 件 × 200 文字 |

補完を要求しない条件: キャレットが末尾にない、入力が 3 文字未満、フォーカスが外れている、パスワード欄などテキスト系以外の `input`。

---

## 各段のメッセージ形式

### ④ 拡張機能 → ネイティブホスト (Native Messaging)

4 バイト LE の長さプレフィックス付き JSON。3 種類のメッセージがあります。

<!-- prettier-ignore -->
```jsonc
// 補完リクエスト
{ "id": 7, "type": "complete", "payload": {
    "textBefore": "お世話にな",
    "textAfter": "",
    "context": { "url": "...", "title": "...", "field": { ... }, "nearbyHtml": "...", "pageText": "...", "scripts": { ... } }
} }

// Esc / 次の入力 / フォーカス離脱で進行中の生成を打ち切る
{ "id": 8, "type": "cancel", "cancelId": 7 }

// 疎通確認
{ "id": 9, "type": "ping" }
```

### ⑤ ネイティブホスト → アプリ (名前付きパイプ + JSON-RPC 2.0)

パイプ名は `\\.\pipe\local-text-assistant.inline-completion.v1`、フレーミングは LSP と同じ `Content-Length: <bytes>\r\n\r\n<json>` です。アプリ側は `vscode-jsonrpc` の `SocketMessageReader` / `SocketMessageWriter` をパイプの socket に繋ぐだけで実装できます。

<!-- prettier-ignore -->
```jsonc
// リクエスト: プロンプトではなく「素材」を構造化したまま渡す
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "completion.complete",
  "params": {
    "source": "edge-inline-completion",
    "maxCandidates": 1,
    "text": { "before": "お世話にな", "after": "" },
    "context": { "url": "...", "title": "...", "field": { ... }, "nearbyHtml": "...", "pageText": "...", "scripts": { ... } }
  }
}
```

### ⑥ アプリ → ネイティブホスト

<!-- prettier-ignore -->
```jsonc
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "candidates": [{ "text": "っております。" }],  // 上位から順。空配列なら候補なし
    "model": { "modelId": "phi-4-mini", "variantId": "phi-4-mini-cuda-gpu" },
    "truncated": false
  }
}
```

`candidates` の要素は `{ "text": "..." }` でも素の文字列でも受け付けます。候補は先頭の空白を 1 個に正規化し、`maxCompletionChars` (既定 500) で切り詰めてから拡張機能へ渡します。

候補を出せない場合は JSON-RPC エラーで返します。ホストはコードを理由コードへ変換し、拡張機能はゴーストを表示しません。

| コード   | 理由コード        | 意味                                          |
| -------- | ----------------- | --------------------------------------------- |
| `-31001` | `modelNotLoaded`  | モデルが未ロード                              |
| `-31002` | `featureDisabled` | アシスタント設定でテキスト補完が無効          |
| `-31003` | `busy`            | 他の生成処理で占有中                          |
| `-32800` | `cancelled`       | `$/cancelRequest` により中断 (LSP と同じ作法) |
| その他   | `appError`        | 上記以外のエラー                              |

`-32768`〜`-32000` は JSON-RPC の予約帯 (vscode-jsonrpc も `-32001` を `UnknownErrorCode` として使う) なので、アプリ固有のコードは `-31000` 番台に置いています。キャンセルの `-32800` だけは LSP の慣例に合わせています。

キャンセルは LSP と同じ `$/cancelRequest` 通知 (`params: { "id": <元リクエストの id> }`) です。アプリは生成を中断し、元のリクエスト ID に対して `-32800` を返してください。ローカルモデルは同時に 1 件しか処理できないため、破棄する候補のためにモデルを占有させないようこの経路を用意しています。

### ⑦ ネイティブホスト → 拡張機能

<!-- prettier-ignore -->
```jsonc
{
  "id": 7,
  "completion": "っております。",       // 先頭候補。従来の拡張機能との互換のため残している
  "candidates": ["っております。"],
  "model": { "modelId": "phi-4-mini", "variantId": "phi-4-mini-cuda-gpu" },
  "truncated": false,
  "reason": null                        // 候補が空のときだけ理由コードが入る
}
```

---

## 3 つのモード

`native-host/config.json` の `mode` で、候補をどこから受け取るかを切り替えます。

| モード       | 候補の出どころ                        | プロンプトを組むのは    | 用途                                     |
| ------------ | ------------------------------------- | ----------------------- | ---------------------------------------- |
| `app` (既定) | Local Text Assistant (名前付きパイプ) | アプリ                  | 本来の構成。アプリの設定がそのまま効く   |
| `openai`     | 任意の OpenAI 互換エンドポイント      | `native-host/prompt.js` | LM Studio / Ollama など単体での検証      |
| `mock`       | 決め打ちのルール                      | —                       | プロトコルと拡張機能だけを切り離して確認 |

アプリに接続できないときの挙動は `fallback` で決まります。既定の `config.json` は `"fallback": "mock"` にしてあり、アプリを起動していなくてもゴーストの表示だけ確認できます。`"fallback": "none"` にすると候補を出さず `reason` だけを返します。

### アプリ側の実装

| ファイル                                                           | 役割                                                     |
| ------------------------------------------------------------------ | -------------------------------------------------------- |
| `apps/desktop/src/main/integrations/inline-completion/server.ts`   | 名前付きパイプの待ち受けと JSON-RPC 配線、キャンセル処理 |
| `apps/desktop/src/main/integrations/inline-completion/protocol.ts` | 外部から届く JSON の検証と長さ上限                       |
| `apps/desktop/src/main/integrations/inline-completion/prompt.ts`   | プロンプト構築 (プロフィール設定を反映)                  |
| `apps/desktop/src/main/integrations/inline-completion/service.ts`  | ロード済みモデルでの推論、推論パラメータの適用           |
| `apps/desktop/src/shared/contracts/inline-completion.ts`           | リクエスト・レスポンス型とエラーコード                   |

アプリ側の挙動で押さえておく点:

- **アシスタント設定に従う**: 「アシスタントを有効化」と「テキスト補完」が両方オンでなければ `featureDisabled` を返します
- **推論パラメータ**: ホーム画面で保存した temperature / topP / topK / frequencyPenalty / presencePenalty をそのまま使います。`maxTokens` だけは補完用に 64 トークンを上限として抑えます
- **同時実行は 1 件**: ローカルモデルは同時に 1 件しか処理できないため、生成中に来た要求は待たせずに `busy` を返します。待たせても返す頃には入力が進んで候補が無効になっているだけです
- **キャンセルの限界**: Foundry Local SDK の `completeChat` は FFI 呼び出しで、開始後は中断できません。`$/cancelRequest` を受けても生成自体は完走し、結果を破棄します

---

## フォルダ構成

```
edge-inline-completion/
├── extension/          # Edge (Manifest V3) 拡張機能本体
│   ├── manifest.json
│   ├── background.js   # ホストとの接続・中継、リクエスト ID 対応付け、キャンセル転送
│   ├── content.js      # 入力検知・コンテキスト抽出・ゴースト描画・Tab/Esc
│   └── content.css
├── native-host/        # Native Messaging ホスト (Node.js / 依存なし)
│   ├── host.js         # フレーミングとモード振り分け
│   ├── app-client.js   # アプリへの JSON-RPC クライアント (名前付きパイプ)
│   ├── prompt.js       # openai モード専用のプロンプト整形
│   ├── config.json     # モード・パイプ名・タイムアウト
│   ├── host.bat        # レジストリ登録用ラッパー
│   ├── install.ps1     # Edge へのホスト登録
│   └── uninstall.ps1
└── test/
    ├── protocol.test.mjs    # ホストのプロトコル自動テスト
    ├── app-interop.test.mjs # アプリ (vscode-jsonrpc) との相互運用テスト
    └── test-page.html       # 手動テスト用ページ
```

---

## セットアップ

### 1. 拡張機能の読み込み

1. Edge で `edge://extensions` を開く
2. 「開発者モード」を有効化
3. 「展開して読み込み」で `extension/` フォルダを選択
4. 表示された **拡張機能 ID** (32 文字の英字) を控える

### 2. ネイティブホストの登録

PowerShell で実行:

```powershell
cd edge-inline-completion\native-host
.\install.ps1 -ExtensionId <控えた拡張機能ID>
```

レジストリ `HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\com.localassistant.inline_completion` にマニフェストが登録されます。登録後、`edge://extensions` で拡張機能を再読み込みしてください。

解除は `.\uninstall.ps1` です。

### 3. 動作確認 (アプリなし / モック)

`native-host/config.json` を `"mode": "mock"` にすると、LLM もアプリもなしで表示だけ確認できます。

1. Edge で `test/test-page.html` を開く (`file://` を許可するため、拡張機能の詳細設定で「ファイルの URL へのアクセスを許可する」を有効化)
2. 入力欄に `hello` や `こんにちは` と入力して待つ
3. 灰色の候補 (`, world!` / `、世界!`) が表示される
4. **Tab** で確定、**Esc** で破棄されることを確認

### 4. アプリから候補を受け取る

1. `native-host/config.json` を `"mode": "app"` にする (既定)
2. リポジトリルートで `pnpm dev` でアプリを起動し、ホーム画面でモデルを選んで「適用」する
3. 設定画面で「アシスタントを有効化」と「テキスト補完」をオンにする
4. Edge の入力欄に入力すると、アプリのモデルが候補を返す

アプリ側は起動時にパイプを開き、コンソールに `Inline completion pipe is listening on \\.\pipe\...` を出します。ホスト側は `host.log` に `connected \\.\pipe\...` が出れば接続できています。

| `reason`          | 原因                                                |
| ----------------- | --------------------------------------------------- |
| `notRunning`      | アプリが起動していない / パイプを開けていない       |
| `modelNotLoaded`  | ホーム画面でモデルを「適用」していない              |
| `featureDisabled` | アシスタント設定でアシスタントかテキスト補完がオフ  |
| `busy`            | 直前の生成がまだ終わっていない (入力を止めれば解消) |
| `timeout`         | 生成が `requestTimeoutMs` 以内に終わらなかった      |

### 5. アプリを使わず OpenAI 互換エンドポイントに直接繋ぐ (任意)

```json
{
  "mode": "openai",
  "endpoint": "http://127.0.0.1:1234/v1/chat/completions",
  "model": "phi-4-mini",
  "maxTokens": 48,
  "log": true
}
```

ホストはリクエストごとに設定を読み直さないため、変更後は Edge の拡張機能を再読み込みしてホストプロセスを再起動してください。

---

## config.json の設定項目

| キー                 | 既定値                                               | 対象モード | 説明                                              |
| -------------------- | ---------------------------------------------------- | ---------- | ------------------------------------------------- |
| `mode`               | `"app"`                                              | —          | `app` / `openai` / `mock`                         |
| `pipeName`           | `\\.\pipe\local-text-assistant.inline-completion.v1` | `app`      | アプリが待ち受けるパイプ名                        |
| `connectTimeoutMs`   | `1000`                                               | `app`      | パイプ接続のタイムアウト                          |
| `requestTimeoutMs`   | `12000`                                              | `app`      | 候補待ちのタイムアウト (超過時はキャンセルを送る) |
| `maxCandidates`      | `1`                                                  | `app`      | アプリに要求する候補数                            |
| `fallback`           | `"none"`                                             | `app`      | 接続できないときの代替 (`none` / `mock`)          |
| `endpoint`           | `http://127.0.0.1:1234/v1/chat/completions`          | `openai`   | チャット補完エンドポイント                        |
| `model`              | `"phi-4-mini"`                                       | `openai`   | モデル名                                          |
| `maxTokens`          | `48`                                                 | `openai`   | 生成上限トークン数                                |
| `maxCompletionChars` | `500`                                                | 共通       | 候補を切り詰める文字数                            |
| `log`                | `false`                                              | 共通       | `native-host/host.log` への出力                   |

タイムアウトは 3 段構えです: パイプ接続 1 秒 → ホストの候補待ち 12 秒 → service worker 側の全体タイムアウト 15 秒。

---

## 自動テスト

いずれもアプリの起動は不要です (テスト内でアプリ役を立てます)。

```powershell
cd edge-inline-completion
node test\protocol.test.mjs
node test\app-interop.test.mjs
```

`protocol.test.mjs` はホストを実際に起動して検証します: ping/pong、モック補完、連結フレームの分割、アプリ未起動時の理由コード、mock フォールバック、アプリからの候補受け取り、エラーコードの変換、`$/cancelRequest` の転送。

`app-interop.test.mjs` は `app-client.js` の手書きフレーミングが、アプリ側が使う `vscode-jsonrpc` の `SocketMessageReader` / `SocketMessageWriter` と本当に噛み合うかを実物同士で確認します (`protocol.test.mjs` のアプリ役も手書きなので、両方が同じ勘違いをしていると気づけないため)。リポジトリルートで `pnpm install` していない場合はスキップされます。

---

## トラブルシュート

| 症状               | 確認すること                                                              |
| ------------------ | ------------------------------------------------------------------------- |
| 候補が出ない       | `host.log` の `reason` (`notRunning` / `modelNotLoaded` / `timeout` など) |
| `host.log` が空    | `config.json` の `"log": true`                                            |
| ホストに繋がらない | `edge://extensions` → 拡張機能の「サービス ワーカー」のコンソール         |
| 候補が遅い         | アプリ側の `maxTokens` 相当の推論パラメータ、`requestTimeoutMs`           |

---

## 制限事項 (開発用の簡易実装)

- 候補表示はキャレットが末尾にある場合のみ
- `input` / `textarea` のゴースト表示はミラーオーバーレイ方式のため、特殊なスタイルのサイトではずれる可能性あり
- `contenteditable` は候補用の span を一時挿入するため、高機能エディタ (Google Docs 等) では動作しない場合あり
- ページ内容 (本文抜粋・HTML・スクリプト抜粋) を別プロセスへ送信するため、機密ページでの使用には注意
- 名前付きパイプに認証はなく、同一ユーザーのプロセスであれば接続できる
