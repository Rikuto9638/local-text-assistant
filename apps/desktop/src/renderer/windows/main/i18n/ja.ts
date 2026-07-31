export const ja = {
  app: {
    name: 'Local Text Assistant',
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
    enableAssistant: 'アシスタントを有効にする',
    on: 'オン',
    off: 'オフ',
    featureToggles: {
      title: '機能',
      description: 'アシスタントの各機能を個別に切り替えます。',
    },
    features: {
      readingAssistance: {
        name: '読解支援',
        description: '選択したテキストの説明、翻訳、要約、質問を行います。',
      },
      writingAssistance: {
        name: '執筆支援',
        description: '選択したテキストの推敲や、文章の下書き・続きを作成します。',
      },
      autocomplete: {
        name: 'テキスト補完',
        description: '入力中の文章を自然に補完します。',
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
      systemIntegration: 'システム連携',
      foundryLocal: 'Foundry Local',
      modelStatus: 'モデル状態',
      currentModel: '現在のモデル',
      variant: 'バリアント',
      ready: 'アクティブ',
      initializing: '初期化中',
      restarting: '再起動中',
      unavailable: '利用不可',
      loaded: 'ロード済み',
      refreshing: 'カタログを更新中',
      error: 'エラー',
      notInitialized: '未初期化',
      preparing: '準備中',
      downloading: 'ダウンロード中',
      loading: 'ロード中',
      unloading: 'アンロード中',
      removing: 'キャッシュを削除中',
      notLoaded: '未ロード',
      notAvailable: '—',
    },
    model: {
      title: 'モデル選択',
      description: 'ローカルモデルのバリアントを選択、ダウンロード、ロードします',
      modelLabel: 'モデル',
      variantLabel: 'バリアント',
      selectModelPlaceholder: 'モデルを選択',
      selectVariantPlaceholder: 'バリアントを選択',
      searchPlaceholder: 'モデルを検索…',
      noSearchResults: '一致するモデルがありません',
      selectModelHelp: '適用するモデルとバリアントを選択してください。',
      catalogEmpty: 'カタログに利用可能なモデルがありません。',
      metadataUnavailable: 'バリアントの詳細情報を取得できません。',
      cached: 'キャッシュ済み',
      notCached: '未キャッシュ',
      loaded: 'ロード済み',
      refresh: '更新',
      manageModels: 'モデルを管理',
      cancelDownload: 'キャンセル',
      unload: 'アンロード',
      apply: '適用',
      applying: '適用中…',
      applied: '適用済み',
      inference: {
        title: '推論パラメーター',
        description: '選択したモデルバリアントの生成動作を設定します。',
        temperature: 'Temperature',
        topP: 'Top P',
        maxInputTokens: '入力トークン上限',
        maxOutputTokens: '出力トークン上限',
        topK: 'Top K',
        frequencyPenalty: '頻度ペナルティ',
        presencePenalty: '存在ペナルティ',
        thinking: '思考',
        reasoningLevel: '推論レベル',
        thinkingToggleDescription: 'このモデルの拡張思考を有効または無効にします。',
        thinkingEffortDescription: 'このモデルが行う推論の量を選択します。',
        thinkingEffort: {
          low: '低',
          medium: '中',
          high: '高',
        },
      },
      status: {
        operationFailed: 'モデル操作に失敗しました',
        preparingExecutionProviders: '実行プロバイダーを準備しています',
        downloadingExecutionProviders: '実行プロバイダーをダウンロードしています',
        executionProviderProgress: '{{provider}} · {{current}}/{{total}} · {{progress}}%',
        refreshingCatalog: 'モデルカタログを更新しています',
        savingSelection: '適用したモデルを保存しています',
        selectModel: 'モデルが選択されていません',
        applied: 'このモデルは適用済みでロードされています',
        availableLocally: 'このバリアントはローカルで利用できます',
        downloadRequired: 'このバリアントはダウンロードが必要です',
      },
    },
    modelManager: {
      title: 'モデルを管理',
      description: 'キャッシュ済みモデルのバリアントを確認、ロード、削除します。',
      refresh: '更新',
      openModelCacheFolder: 'モデルキャッシュフォルダーを開く',
      searchPlaceholder: 'キャッシュ済みモデルとバリアントを検索…',
      noSearchResults: '一致するキャッシュ済みモデルまたはバリアントがありません。',
      cacheSummary: '{{count}} 件のキャッシュ · {{size}}',
      emptyTitle: 'キャッシュ済みモデルがありません',
      emptyDescription: 'ホームからモデルをダウンロードすると、ここで管理できます。',
      variantCount: '{{count}} バリアント',
      loaded: 'ロード済み',
      cached: 'キャッシュ済み',
      metadataUnavailable: '詳細情報なし',
      unload: 'アンロード',
      delete: '削除',
      close: '閉じる',
      deleteConfirm: {
        title: 'キャッシュ済みモデルを削除しますか？',
        description:
          '{{model}} · {{variant}} のローカルファイルを削除します。後で再度ダウンロードできます。',
        appliedWarning:
          'このバリアントは選択されたままですが、再度ダウンロードするまで自動的にロードされません。',
        cancel: 'キャンセル',
        confirm: 'キャッシュを削除',
      },
    },
  },
  profile: {
    title: 'ユーザープロフィール',
    description: '役割、文章スタイル、設定に合わせてアシスタントを調整します。',
    unavailable: 'プロフィール設定を利用できません。',
    personalContext: {
      title: '個人コンテキスト',
      description: '業務を理解するために役立つ背景情報をアシスタントに提供します。',
      label: '経歴と担当業務',
      placeholder: '役割、担当業務、専門分野、その他の関連情報を入力してください。',
    },
    responseGuidelines: {
      title: '応答ガイドライン',
      description: 'アシスタントが応答を構成し、提示する方法を指定します。',
      label: 'コミュニケーションと文章作成の指針',
      placeholder: '希望する文体、詳細度、構成、用語などを入力してください。',
    },
    save: '保存',
  },
  shortcuts: {
    title: 'ショートカット',
    description: 'Local Text Assistant で使用するキーボードショートカットを確認、変更します。',
    unavailable: 'ショートカット設定を利用できません。',
    card: {
      title: 'キーボードショートカット',
      description: '変更する項目を選び、新しいキーの組み合わせを記録します。',
    },
    activation: {
      title: 'グローバル',
      label: '起動',
    },
    actions: {
      items: {
        explain: '説明',
        translate: '翻訳',
        polish: '推敲',
        shorten: '短縮',
        expand: '展開',
        summarize: '要約',
        ask: '質問',
        draft: '下書き',
        continue: '続きを作成',
      },
    },
    groups: {
      reading: {
        title: '読解',
      },
      writing: {
        title: '執筆',
      },
    },
    captureLabel: '{{shortcut}}を変更',
    recording: 'ショートカットを押してください',
    captureUnavailable: 'ショートカットの記録を開始できませんでした。',
    captureRestoreFailed: 'グローバル起動ショートカットを復元できませんでした。',
    reset: 'デフォルトに戻す',
    resetLabel: '{{shortcut}}をデフォルトに戻す',
  },
  settings: {
    title: '設定',
    description: 'このデバイスで使用するアプリケーション設定を変更します。',
    groups: {
      general: {
        title: '一般',
        description: 'アプリケーションの表示言語を選択します。',
      },
      assistant: {
        title: 'アシスタントの動作',
        description: '文章作成の注意表示と自動補完の開始タイミングを設定します。',
      },
      advanced: {
        title: '詳細設定',
        description: '接続、コンテキスト取得制限、保存場所を設定します。',
      },
    },
    language: {
      title: '言語',
      description: 'アプリケーション全体で使用する言語を選択します。',
      label: '表示言語',
      english: 'English',
      japanese: '日本語',
    },
    browserExtension: {
      title: 'ブラウザー拡張機能',
      description:
        'インストール済みのブラウザー拡張機能がこのデスクトップアプリへ接続できるようにします。',
      port: '接続ポート',
      portDescription:
        'ブラウザー拡張機能と同じポートを指定してください。既定値：{{port}}。有効範囲：1024～65535。',
      useDefault: 'リセット',
    },
    autocomplete: {
      title: 'テキスト補完',
      description: '入力後にネイティブインライン候補を要求するタイミングを設定します。',
      delayLabel: '起動までの待機時間（ミリ秒）',
      delayDescription: '値を小さくすると候補がより頻繁に要求されます。既定値は 500 ミリ秒です。',
    },
    writing: {
      title: '書き込み結果',
      description: '生成したテキストを書き込む前に表示する注意を設定します。',
      longTextWarning: {
        enabledLabel: '長い結果に注意を表示',
        enabledDescription:
          '確定を妨げずに注意を表示します。オフにすると文字数による注意を無効にします。',
        limitLabel: '長い結果とみなす文字数',
        limitDescription:
          'この文字数を超えると、Shift+Tab でコピーできる旨を表示します。既定値：{{count}}。',
      },
    },
    contextCapture: {
      title: 'コンテキスト取得',
      description:
        '読み取るテキスト、アクセシビリティ構造、ブラウザーページコンテキストの量を設定します。',
      unlimited: {
        label: 'コンテキスト取得を無制限にする',
        description: 'テキスト、構造、ブラウザーページに対するアプリ側の上限を解除します。',
      },
      fields: {
        selectedTextLimit: '選択テキスト（文字数）',
        inputTextLimit: '入力テキスト（文字数）',
        surroundingTextLimit: '前後のテキスト・片側（文字数）',
        documentTextLimit: 'アクセシブルな文書（文字数）',
        accessibilityTreeNodeLimit: 'ウィンドウ構造（ノード数）',
        accessibilityTreeDepthLimit: 'ウィンドウ構造の深さ',
        accessibilityTreeTextLimit: 'ウィンドウ構造のテキスト（文字数）',
        browserPageSizeLimitMiB: 'ブラウザーページのコンテキスト（MiB）',
        browserPageNodeLimit: 'ブラウザーページ構造（ノード数）',
      },
      descriptions: {
        selectedTextLimit:
          'アクションで取得する選択テキストの最大文字数です。既定値は 32,768 です。',
        inputTextLimit: '編集欄全体から取得する最大文字数です。既定値は 32,768 です。',
        surroundingTextLimit:
          '選択範囲またはカーソルの前後からそれぞれ取得します。既定値は 8,192 です。0 で無効にします。',
        documentTextLimit:
          'アクセシブルな文書から取得する最大文字数です。既定値は 32,768 です。0 で無効にします。',
        accessibilityTreeNodeLimit:
          '現在のウィンドウのアクセシビリティ構造から取得するコントロール数です。既定値は 512 です。0 で無効にします。',
        accessibilityTreeDepthLimit:
          '現在のウィンドウから取得する親子階層の最大深度です。既定値は 16 です。0 で無効にします。',
        accessibilityTreeTextLimit:
          'ウィンドウ構造内の名前、ラベル、説明、値に共有する文字数上限です。既定値は 65,536 です。0 で無効にします。',
        browserPageSizeLimitMiB:
          'シリアライズ済みブラウザーページコンテキストの上限です。既定値は 64 MiB です。',
        browserPageNodeLimit:
          'ブラウザーのセマンティックノード数の上限です。既定値は 100,000 です。',
      },
      resourceNotice: '大きな値ほど取得時間とメモリ使用量が増える場合があります。',
    },
    appData: {
      title: 'アプリデータ',
      description: 'Foundry Local の実行データやその他のアプリケーションファイルを保存します。',
      label: 'アプリデータディレクトリ',
      browse: 'アプリデータディレクトリを選択',
      migrating: '移行中…',
      modelCache: {
        label: 'モデルキャッシュディレクトリ',
        description:
          'ダウンロードしたモデルは、既定ではアプリデータ内に保存されます。キャッシュを分ける場合は別のディレクトリを選択してください。',
        browse: 'モデルキャッシュディレクトリを選択',
        useDefault: 'アプリデータの既定値を使用',
        restart: {
          title: 'モデルキャッシュディレクトリを変更しますか？',
          description: 'アプリケーションを再起動し、選択したディレクトリを使用します。',
          moveExistingDescription: '既存のモデルキャッシュを移動',
          cancel: 'キャンセル',
          confirm: '保存して再起動',
          restarting: '再起動中…',
        },
      },
      restart: {
        title: 'アプリデータを移行しますか？',
        description:
          '現在のアプリデータを新しいディレクトリへコピーします。移行後、アプリケーションは再起動します。',
        cancel: 'キャンセル',
        confirm: '移行して再起動',
      },
    },
  },
  placeholder: {
    connected: '機能が接続されると、実際の操作項目とデータがここに表示されます。',
  },
  nativeHelper: {
    restarting: 'Windows ネイティブ連携を再起動しています…',
    restored: 'Windows ネイティブ連携が復旧しました。',
    warnings: {
      hotkeyUnavailable: {
        title: 'グローバルショートカットが別のアプリケーションと競合しています',
        description:
          '設定は保存されましたが、同じキーの組み合わせを別のアプリケーションが使用している間は Local Text Assistant に登録できません。',
      },
    },
    errors: {
      helperNotFound: 'Windows Native Helper が見つかりません。',
      helperInitializationFailed: 'Windows Native Helper を初期化できませんでした。',
      hookInstallFailed: 'Windows の入力監視を開始できませんでした。',
      captureWorkerUnresponsive: '対象アプリケーションがコンテキスト取得に応答しません。',
      helperExited: 'Windows Native Helper が予期せず終了しました。',
      unknown: 'Windows のネイティブ連携を利用できません。',
    },
  },
} as const
