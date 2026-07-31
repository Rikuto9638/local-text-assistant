# Local Text Assistant

Foundry Local を利用して、文章作成をローカルモデルで支援する Electron デスクトップアプリです。Windows のネイティブヘルパーを通じて他アプリの選択テキストや入力欄を読み取り、オーバーレイで候補を提示します。現在はモデルによる生成処理だけがダミー実装です。

## 実装状況

| 機能                             | 状況           | 現在できること                                                                                       |
| -------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------- |
| モデル管理                       | 実装済み       | カタログ更新、モデルとバリアントの選択、ダウンロードとキャンセル、ロード、アンロード、キャッシュ削除 |
| Foundry Local 連携               | 実装済み       | 実行プロバイダーの準備、処理状況と進捗の表示、適用モデルの保存と起動時の復元、推論パラメーターの保存 |
| Windows ネイティブヘルパー       | 実装済み       | UI Automation による選択テキスト・入力欄・キャレット位置の取得、キー入力の横取り、オーバーレイの配置 |
| アクションメニュー               | 生成のみダミー | 起動ショートカットでメニューを表示し、推敲・翻訳・要約などを実行して結果をオーバーレイに表示         |
| テキスト補完                     | 生成のみダミー | 入力を検知して候補をゴースト表示し、Tab で確定、Esc で破棄                                           |
| アプリ設定                       | 実装済み       | 日本語・英語の切り替え、補完の待機時間、アプリデータとモデルキャッシュの保存先の移行                 |
| ユーザープロフィール             | 保存のみ       | 個人コンテキストと応答ガイドラインを保存（生成にはまだ反映されません）                               |
| ショートカット                   | 実装済み       | 起動と各アクションのショートカットの変更、既定値への復元                                             |
| クリップボード候補・フォーム入力 | 設定のみ       | 有効状態を保存                                                                                       |
| Edge 拡張機能連携                | 未実装         | アプリ側の名前付きパイプは未実装（[edge-inline-completion](edge-inline-completion/README.md) 参照）  |

アクションメニューとテキスト補完は、コンテキスト取得からオーバーレイ表示（補完は Tab での挿入まで）が動作しますが、生成部分は `DummyAssistantActionExecutor` / `DummyCompletionExecutor` が固定文字列を返します。

## 必要な環境

- Windows 11（x64 または ARM64）
- Git for Windows
- Node.js 22.13 以上（推奨: Node.js 24 LTS）
- pnpm 11
- .NET SDK 10（Windows ネイティブヘルパーのビルドに必要）

Foundry Local 本体のインストールは不要です。推論に必要なネイティブライブラリは `pnpm install` 時に SDK が取得します。

未導入の場合は PowerShell からインストールします。

```powershell
winget install --id Git.Git -e
winget install --id OpenJS.NodeJS.LTS -e
winget install --id Microsoft.DotNet.SDK.10
npm install --global pnpm@latest-11
```

## セットアップと起動

リポジトリのルートで依存関係をインストールし、アプリを起動します。

```powershell
pnpm install
pnpm dev:win
```

`pnpm dev:win` は Windows ネイティブヘルパー（.NET）を Debug ビルドしてからアプリを起動します。ヘルパーを再ビルドせずに起動する場合は `pnpm dev` を使用します。

ホーム画面でモデルとバリアントを選び、「適用」を押すと、未取得の場合はダウンロードした後にモデルをロードします。モデルは既定でアプリデータ内（開発時は `runtime/app-data/foundry/cache/models`）に保存され、設定画面から保存先を変更できます。

アシスタントは他のアプリ上で `Ctrl+Shift+X`（既定）を押すと起動し、選択テキストや入力欄の状態に応じたアクションメニューを表示します。

## 開発用コマンド

```powershell
pnpm lint
pnpm typecheck
pnpm format
pnpm build
pnpm build:win
```

## 構成

- `apps/desktop/src/main`: Electron メインプロセス、Foundry Local SDK、設定保存、アシスタント、IPC
- `apps/desktop/src/preload`: レンダラーへ公開する限定された IPC API
- `apps/desktop/src/renderer`: React によるメイン画面とオーバーレイ
- `apps/desktop/src/shared`: IPC 契約と共有型
- `apps/helper/windows`: Windows ネイティブヘルパー（.NET）。UI Automation、入力フック、オーバーレイ制御を担当し、メインプロセスと JSON-RPC で通信します
- `edge-inline-completion`: Edge 拡張機能による補完の検証用（pnpm ワークスペース外）

Foundry Local SDK は Electron のメインプロセスから直接利用し、バックエンドサーバーや REST サービスは起動しません。レンダラーでは `contextIsolation: true`、`nodeIntegration: false`、sandbox を有効にしています。
