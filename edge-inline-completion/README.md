# Edge Inline Completion (開発用)

現在のタブのページコンテキスト (HTML / JavaScript) を抽出し、Native Messaging 経由でローカル LLM に渡してテキスト補完候補を取得、入力欄にゴーストテキスト (灰色) で表示する Edge 拡張機能です。

- **Tab**: 候補を実際に入力として確定
- **Esc**: 候補と進行中のリクエストを無効化

このフォルダは `local-text-assistant` (pnpm ワークスペース) とは独立しており、依存パッケージのインストールは不要です (Node.js 20+ のみ使用)。

## フォルダ構成

```
edge-inline-completion/
├── extension/        # Edge (Manifest V3) 拡張機能本体
│   ├── manifest.json
│   ├── background.js # Native Messaging ホストとの接続・中継
│   ├── content.js    # コンテキスト抽出・ゴーストテキスト・Tab/Esc 処理
│   └── content.css
├── native-host/      # Native Messaging ホスト (Node.js)
│   ├── host.js       # 本体 (mock / openai の 2 モード)
│   ├── host.bat      # レジストリ登録用ラッパー
│   ├── config.json   # モード・エンドポイント設定
│   ├── install.ps1   # Edge へのホスト登録
│   └── uninstall.ps1
└── test/
    ├── protocol.test.mjs # ホストのプロトコル自動テスト
    └── test-page.html    # 手動テスト用ページ
```

## 動作の流れ

1. `content.js` が入力欄 (`input` / `textarea` / `contenteditable`) への入力を検知 (400ms デバウンス)
2. ページの URL・タイトル・フィールド周辺の HTML・本文抜粋・スクリプト情報 (外部 src 一覧 + インライン抜粋) を LLM 向けに抽出
3. `background.js` が `connectNative` でホストに転送
4. ホストが補完テキストを返す (mock または OpenAI 互換 API)
5. 候補をゴーストテキストとして灰色表示。**Tab** で確定、**Esc** で破棄

簡単化のため、候補はキャレットが入力テキストの**末尾**にあるときだけ表示されます。パスワード欄などテキスト系以外の input は対象外です。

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

### 3. 動作確認 (モックモード)

`native-host/config.json` の初期値は `"mode": "mock"` で、LLM なしで動作します。

1. Edge で `test/test-page.html` を開く (`file://` を許可するため、拡張機能の詳細設定で「ファイルの URL へのアクセスを許可する」を有効化)
2. 入力欄に `hello` や `こんにちは` と入力して待つ
3. 灰色の候補 (`, world!` / `、世界!`) が表示される
4. **Tab** で確定、**Esc** で破棄されることを確認

うまく動かない場合は `native-host/host.log` (`config.json` の `"log": true` で出力) と、`edge://extensions` → 拡張機能の「サービス ワーカー」のコンソールを確認してください。

### 4. ローカル LLM に接続する (任意)

OpenAI 互換のチャット補完 API があれば接続できます (Foundry Local のサービスモード、LM Studio、Ollama など)。`native-host/config.json` を編集:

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

## 自動テスト

ホストの Native Messaging プロトコル (長さプレフィックス付き JSON のフレーミング、ping/pong、モック補完、連結フレームの分割) を検証します:

```powershell
cd edge-inline-completion
node test\protocol.test.mjs
```

## 制限事項 (開発用の簡易実装)

- 候補表示はキャレットが末尾にある場合のみ
- `input` / `textarea` のゴースト表示はミラーオーバーレイ方式のため、特殊なスタイルのサイトではずれる可能性あり
- `contenteditable` は候補用の span を一時挿入するため、高機能エディタ (Google Docs 等) では動作しない場合あり
- ページ内容 (本文抜粋・HTML・スクリプト抜粋) を外部プロセスの LLM に送信するため、機密ページでの使用には注意
