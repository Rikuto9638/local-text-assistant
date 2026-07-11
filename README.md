# Local Text Assistant

Foundry Local の `phi-4-mini` を Electron のメインプロセス内で直接実行する、疎通確認用の最小アプリです。バックエンドサーバーや REST サービスは起動せず、レンダラーは限定された IPC API だけを利用します。

## 必要な環境

- Windows 11（x64 または ARM64）
- Git for Windows
- Node.js 20 以上（推奨: Node.js 24 LTS）
- pnpm 10.17.1
- Foundry Local

PowerShell で未導入のツールをインストールします。

```powershell
winget install --id Git.Git -e
winget install --id OpenJS.NodeJS.LTS -e
winget install --id Microsoft.FoundryLocal -e
npm install --global pnpm@10.17.1
```

インストール後は VSCode とターミナルを開き直し、バージョンを確認してください。

```powershell
git --version
node --version
pnpm --version
foundry --version
```

## 初回セットアップ

リポジトリのルートで依存関係をインストールします。

```powershell
pnpm install
```

利用可能なモデルを確認し、`phi-4-mini` を事前取得します。モデル別名を指定することで、Foundry Local が端末に合うモデルバリアントと ONNX Runtime 実行プロバイダーを選択します。

```powershell
foundry model info phi-4-mini
foundry model download phi-4-mini
```

アプリ側にも初回実行時のダウンロード処理があるため、事前取得を省略しても動作します。ただし、最初の送信はモデルや実行プロバイダーの取得で数分かかる場合があります。

## 起動と疎通確認

リポジトリのルートで起動します。

```powershell
pnpm dev
```

1. Electron の画面に任意のテキストを入力します。
2. 「送信」を押します。
3. 「応答」欄に `phi-4-mini` の文章が表示されれば疎通成功です。

開発用の一括確認は次のとおりです。

```powershell
pnpm format
pnpm lint
pnpm typecheck
pnpm build
```

## 構成とセキュリティ

- `app/src/main`: Foundry Local SDK の初期化、モデルのロード、ネイティブ推論、IPC ハンドラー
- `app/src/preload`: `contextBridge` で `infer(prompt)` だけを公開
- `app/src/renderer`: React の 1 画面 UI
- `contextIsolation: true`、`nodeIntegration: false`、sandbox 有効
- Foundry Local の Web/REST サービスは不使用

## トラブルシューティング

- `foundry` が見つからない: VSCode と PowerShell を再起動し、`foundry --version` を再確認します。
- モデルが見つからない: `foundry model list` と `foundry model info phi-4-mini` を実行します。
- 初回応答が遅い: モデルと実行プロバイダーの取得・ロード完了まで待ちます。以降はキャッシュが利用されます。
- 依存関係のネイティブ部分で失敗する: Node.js が端末と同じアーキテクチャであることを確認し、`pnpm install --force` を実行します。
