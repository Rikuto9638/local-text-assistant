# Local Text Assistant

Foundry Local を利用して、文章作成をローカルモデルで支援する Electron デスクトップアプリです。現在はモデル管理と設定画面までを実装しており、テキスト補完などの文章支援機能は開発中です。

## 実装状況

| 機能                         | 状況     | 現在できること                                                                                       |
| ---------------------------- | -------- | ---------------------------------------------------------------------------------------------------- |
| モデル管理                   | 実装済み | カタログ更新、モデルとバリアントの選択、ダウンロードとキャンセル、ロード、アンロード、キャッシュ削除 |
| Foundry Local 連携           | 実装済み | 実行プロバイダーの準備、処理状況と進捗の表示、適用モデルの保存と起動時の復元                         |
| 共有モデルキャッシュ         | 実装済み | Foundry CLI と同じキャッシュを参照し、CLI で取得済みのモデルを利用                                   |
| アプリ設定                   | 実装済み | 日本語・英語の切り替え、アプリデータ保存先の移行                                                     |
| アシスタント設定             | 設定のみ | 全体設定と、テキスト補完・選択テキスト操作・クリップボード候補・フォーム入力の有効状態を保存         |
| ブラウザのインライン補完     | 実装済み | 名前付きパイプで補完リクエストを受け付け、ロード済みモデルと保存済み推論パラメータで候補を返す       |
| 文章支援                     | 未実装   | モデルを使った生成処理、各アプリの入力欄や選択テキストとの連携                                       |
| プロフィール・ショートカット | 未実装   | 現在はプレースホルダー画面                                                                           |
| オーバーレイ                 | 未実装   | ウィンドウの土台とプレースホルダーのみ                                                               |

## 必要な環境

- Windows 11（x64 または ARM64）
- Git for Windows
- Node.js 22.13 以上（推奨: Node.js 24 LTS）
- pnpm 11
- Foundry Local

未導入の場合は PowerShell からインストールします。

```powershell
winget install --id Git.Git -e
winget install --id OpenJS.NodeJS.LTS -e
winget install --id Microsoft.FoundryLocal -e
npm install --global pnpm@latest-11
```

## セットアップと起動

リポジトリのルートで依存関係をインストールし、アプリを起動します。

```powershell
pnpm install
pnpm dev
```

ホーム画面でモデルとバリアントを選び、「適用」を押すと、未取得の場合はダウンロードした後にモデルをロードします。

モデルは Foundry CLI と共有されます。事前に取得する場合は次のコマンドを使用します。

```powershell
foundry model list
foundry model download phi-4-mini
foundry cache list
```

## 開発用コマンド

```powershell
pnpm test
pnpm lint
pnpm typecheck
pnpm build
pnpm format
```

## 構成

- `apps/desktop/src/main`: Electron メインプロセス、Foundry Local SDK、設定保存、IPC
- `apps/desktop/src/preload`: レンダラーへ公開する限定された IPC API
- `apps/desktop/src/renderer`: React によるメイン画面とオーバーレイ
- `apps/desktop/src/shared`: IPC 契約と共有型
- `edge-inline-completion`: Edge 拡張機能とネイティブメッセージングホスト (このアプリから補完候補を受け取る)

Foundry Local SDK は Electron のメインプロセスから直接利用し、バックエンドサーバーや REST サービスは起動しません。レンダラーでは `contextIsolation: true`、`nodeIntegration: false`、sandbox を有効にしています。

外部プロセス向けの唯一の入口は、インライン補完用の Windows 名前付きパイプ (`\\.\pipe\local-text-assistant.inline-completion.v1`) です。TCP ポートは開かず、同一ユーザーのプロセスからのみ接続できます。プロトコルは [edge-inline-completion/README.md](edge-inline-completion/README.md) に記載しています。
