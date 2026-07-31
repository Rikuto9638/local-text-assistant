export const en = {
  overlay: {
    actions: {
      polish: 'Polish',
      explain: 'Explain',
      translate: 'Translate',
      summarize: 'Summarize',
      shorten: 'Shorten',
      expand: 'Expand',
      ask: 'Ask',
      draft: 'Draft',
      continue: 'Continue',
    },
    context: {
      browserExtensionActive: 'Browser extension active',
    },
    loading: {
      title: 'Processing…',
      description: 'Working on your request',
    },
    parameters: {
      targetLanguage: {
        title: 'Target language',
        placeholder: 'Select a target language',
      },
      question: {
        title: 'Ask about the selection',
        placeholder: 'Enter your question',
      },
      instruction: {
        title: 'Draft writing',
        placeholder: 'Describe what you want to write',
      },
      submit: 'Submit',
      submitSingleLineHint: 'Enter to submit',
      submitHint: 'Enter to submit · Shift+Enter for a new line',
    },
    result: {
      before: 'Before',
      after: 'After',
      accept: 'Accept',
      reject: 'Reject',
      copy: 'Copy',
      retry: 'Retry',
      applyUnavailable: 'Automatic writing is unavailable. Copy the result instead.',
      longTextWarning:
        'Long results may be slow or fail to write in some applications. Press <shortcut>Shift+Tab</shortcut> to copy instead.',
    },
    completion: {
      title: 'Suggestion',
      accept: 'Accept',
      dismiss: 'Dismiss',
    },
    error: 'Error',
    back: 'Back',
    close: 'Close',
    errors: {
      contextUnavailable: 'Windows could not determine the current text context.',
      noAvailableContext: 'Select text or place the cursor in an editable field, then try again.',
      featureDisabled: 'The relevant assistant feature is currently disabled.',
      browserExtensionCaptureFailed:
        'The browser extension could not capture the current page. Open the assistant again.',
      captureBusy: 'The current application context is already being captured.',
      captureTimedOut: 'The application took too long to provide its current context.',
      foregroundChanged: 'The active application changed during capture. Please try again.',
      contextChanged: 'The active text field or selection changed. Open the assistant again.',
      selectionEmpty: 'The selected text is no longer available. Open the assistant again.',
      inputUnavailable: 'Windows could not read the current editable text.',
      captureCancelled: 'The context capture was cancelled.',
      automationFailed: 'Windows could not read the current application context.',
      actionFailed: 'The assistant could not complete this action.',
      editUnsupported:
        'The current application does not expose a safe automatic text-edit interface.',
      contextInvalid: 'The captured text context has expired.',
      focusRestoreFailed: 'Windows could not restore the original application.',
      inputInjectionFailed: 'Windows could not insert the complete result.',
      textEditFailed: 'The result could not be applied to the original text.',
      unknown: 'The current application context could not be captured.',
    },
  },
} as const
