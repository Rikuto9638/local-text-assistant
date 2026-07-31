export const ja = {
  overlay: {
    actions: {
      polish: '推敲',
      explain: '説明',
      translate: '翻訳',
      summarize: '要約',
      shorten: '短くする',
      expand: '詳しくする',
      ask: '質問',
      draft: '下書き',
      continue: '続きを書く',
    },
    context: {
      browserExtensionActive: 'ブラウザー拡張機能が有効です',
    },
    loading: {
      title: '処理中…',
      description: 'リクエストを処理しています',
    },
    parameters: {
      targetLanguage: {
        title: '翻訳先の言語',
        placeholder: '翻訳先の言語を選択',
      },
      question: {
        title: '選択内容について質問',
        placeholder: '質問を入力',
      },
      instruction: {
        title: '文章の下書き',
        placeholder: '作成したい内容を入力',
      },
      submit: '送信',
      submitSingleLineHint: 'Enter で送信',
      submitHint: 'Enter で送信 · Shift+Enter で改行',
    },
    result: {
      before: '変更前',
      after: '変更後',
      accept: '確定',
      reject: '破棄',
      copy: 'コピー',
      retry: '再生成',
      applyUnavailable: '自動書き込みを利用できません。結果をコピーしてください。',
      longTextWarning:
        '長い結果は、アプリによって書き込みが遅くなったり失敗したりする場合があります。代わりに <shortcut>Shift+Tab</shortcut> でコピーできます。',
    },
    completion: {
      title: '候補',
      accept: '確定',
      dismiss: '閉じる',
    },
    error: 'エラー',
    back: '戻る',
    close: '閉じる',
    errors: {
      contextUnavailable: '現在のテキストコンテキストを判定できませんでした。',
      noAvailableContext: 'テキストを選択するか、編集可能な欄にカーソルを置いてください。',
      featureDisabled: 'この操作に必要なアシスタント機能は無効です。',
      browserExtensionCaptureFailed:
        'ブラウザー拡張機能で現在のページを取得できませんでした。もう一度開いてください。',
      captureBusy: '現在のアプリケーションコンテキストを取得中です。',
      captureTimedOut: 'コンテキストの取得がタイムアウトしました。',
      foregroundChanged: '取得中にアクティブなアプリが変わりました。もう一度お試しください。',
      contextChanged: '対象の入力欄または選択範囲が変わりました。もう一度開いてください。',
      selectionEmpty: '選択したテキストを取得できません。もう一度開いてください。',
      inputUnavailable: '現在の編集テキストを Windows から取得できませんでした。',
      captureCancelled: 'コンテキストの取得がキャンセルされました。',
      automationFailed: 'Windows から現在のアプリケーションコンテキストを取得できませんでした。',
      actionFailed: 'アシスタントはこの操作を完了できませんでした。',
      editUnsupported:
        '現在のアプリケーションには、安全に自動書き込みできるテキスト編集インターフェースがありません。',
      contextInvalid: '取得したテキストコンテキストの有効期限が切れました。',
      focusRestoreFailed: '元のアプリケーションに戻れませんでした。',
      inputInjectionFailed: '結果の全文を挿入できませんでした。',
      textEditFailed: '結果を元のテキストに適用できませんでした。',
      unknown: '現在のアプリケーションコンテキストを取得できませんでした。',
    },
  },
} as const
