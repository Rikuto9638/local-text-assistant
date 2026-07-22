export const ja = {
  app: {
    name: 'Local Text Assistant',
  },
  common: {
    saveStatus: {
      saving: '保存中…',
      saved: '保存しました',
      error: '保存できませんでした。',
    },
  },
  sidebar: {
    toggle: 'ナビゲーションサイドバーを切り替える',
    resizeOrToggle: 'ドラッグして幅を変更、またはクリックして開閉',
  },
  navigation: {
    home: 'ホーム',
    profile: 'ユーザープロフィール',
    shortcuts: 'ショートカット',
    settings: '設定',
  },
  home: {
    title: 'ホーム',
    description: 'ローカル文章アシスタントを操作し、現在の実行状態を確認します。',
    assistant: 'アシスタント',
    assistantDescription: 'アシスタント全体を有効または無効にします。',
    running: '実行中',
    enableAssistant: 'アシスタントを有効にする',
    on: 'オン',
    off: 'オフ',
    featureToggles: {
      title: '機能',
      description: 'アシスタントの各機能を個別に切り替えます。',
    },
    features: {
      autocomplete: {
        name: 'テキスト補完',
        description: '入力中の文章を自然に補完します。',
      },
      selectedText: {
        name: '選択テキスト操作',
        description: '選択したテキストを書き換え、要約、変換します。',
      },
      clipboard: {
        name: 'クリップボード候補',
        description: 'コピーした内容に応じた便利な操作を表示します。',
      },
      formFilling: {
        name: 'フォーム入力',
        description: '繰り返し入力する項目や回答の作成を支援します。',
      },
    },
    runtime: {
      title: '実行状態',
      description: 'ローカルサービスと使用中のモデル',
      foundryLocal: 'Foundry Local',
      modelStatus: 'モデル状態',
      currentModel: '現在のモデル',
      variant: 'バリアント',
      ready: '準備完了',
      loaded: 'ロード済み',
    },
    model: {
      title: 'モデル選択',
      description: 'ローカルモデルと実行バリアントを選択します',
      modelLabel: 'モデル',
      variantLabel: 'バリアント',
      readyToApply: '適用できます',
      readiness: 'モデルの準備状況：{{percent}}%',
      available: '選択したモデルはローカルで利用できます。ダウンロードは不要です。',
      manage: 'モデルを管理',
      apply: '適用',
    },
  },
  profile: {
    title: 'ユーザープロフィール',
    description: '役割、文章スタイル、設定に合わせてアシスタントを調整します。',
    placeholder: 'プロフィール設定はここに表示されます',
  },
  shortcuts: {
    title: 'ショートカット',
    description: 'Local Text Assistant で使用するキーボードショートカットを確認、変更します。',
    placeholder: 'ショートカット設定はここに表示されます',
  },
  settings: {
    title: '設定',
    description: 'このデバイスで使用するアプリケーション設定を変更します。',
    language: {
      title: '言語',
      description: 'アプリケーション全体で使用する言語を選択します。',
      label: '表示言語',
      english: '英語',
      japanese: '日本語',
    },
    storage: {
      title: 'モデル保存先',
      description: 'ダウンロードしたローカルモデルを保存する場所を指定します。',
      label: 'モデル保存ディレクトリ',
      chooseDirectory: 'モデル保存ディレクトリを選択',
      selectingDirectory: 'フォルダー選択を開いています',
      selectError: 'フォルダー選択を開けませんでした。もう一度お試しください。',
    },
  },
  placeholder: {
    connected: '機能が接続されると、実際の操作項目とデータがここに表示されます。',
  },
} as const
