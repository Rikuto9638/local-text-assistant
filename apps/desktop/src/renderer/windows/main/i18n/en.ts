export const en = {
  app: {
    name: 'Local Text Assistant',
  },
  sidebar: {
    toggle: 'Toggle navigation sidebar',
    resizeOrToggle: 'Drag to resize or click to toggle sidebar',
  },
  navigation: {
    home: 'Home',
    profile: 'User Profile',
    shortcuts: 'Shortcuts',
    settings: 'Settings',
  },
  home: {
    title: 'Home',
    description: 'Control your local writing assistant and review its current runtime status.',
    assistant: 'Assistant',
    assistantDescription: 'Enable or disable the assistant globally.',
    enableAssistant: 'Enable assistant',
    on: 'ON',
    off: 'OFF',
    featureToggles: {
      title: 'Features',
      description: 'Turn individual assistant capabilities on or off.',
    },
    features: {
      readingAssistance: {
        name: 'Reading Assistance',
        description: 'Explain, translate, summarize, or ask about selected text.',
      },
      writingAssistance: {
        name: 'Writing Assistance',
        description: 'Polish selected text or draft and continue writing.',
      },
      autocomplete: {
        name: 'Text Autocomplete',
        description: 'Complete sentences naturally while you type.',
      },
      clipboard: {
        name: 'Clipboard Suggestions',
        description: 'Surface useful actions from copied content.',
      },
      formFilling: {
        name: 'Form Filling',
        description: 'Help complete repetitive fields and responses.',
      },
    },
    runtime: {
      title: 'Runtime Status',
      description: 'Local services and active model',
      systemIntegration: 'System Integration',
      foundryLocal: 'Foundry Local',
      modelStatus: 'Model Status',
      currentModel: 'Current Model',
      variant: 'Variant',
      ready: 'Active',
      initializing: 'Initializing',
      restarting: 'Restarting',
      unavailable: 'Unavailable',
      loaded: 'Loaded',
      refreshing: 'Refreshing catalog',
      error: 'Error',
      notInitialized: 'Not initialized',
      preparing: 'Preparing',
      downloading: 'Downloading',
      loading: 'Loading',
      unloading: 'Unloading',
      removing: 'Removing cached model',
      notLoaded: 'Not loaded',
      notAvailable: '—',
    },
    model: {
      title: 'Model Selection',
      description: 'Choose, download, and load a local model variant',
      modelLabel: 'Model',
      variantLabel: 'Variant',
      selectModelPlaceholder: 'Select a model',
      selectVariantPlaceholder: 'Select a variant',
      searchPlaceholder: 'Search models…',
      noSearchResults: 'No matching models',
      selectModelHelp: 'Select a model and variant before applying.',
      catalogEmpty: 'No models are currently available in the catalog.',
      metadataUnavailable: 'Variant details are unavailable.',
      cached: 'Cached',
      notCached: 'Not cached',
      loaded: 'Loaded',
      refresh: 'Refresh',
      manageModels: 'Manage Models',
      cancelDownload: 'Cancel',
      unload: 'Unload',
      apply: 'Apply',
      applying: 'Applying…',
      applied: 'Applied',
      inference: {
        title: 'Inference Parameters',
        description: 'Configure generation behavior for the selected model variant.',
        temperature: 'Temperature',
        topP: 'Top P',
        maxInputTokens: 'Input Token Limit',
        maxOutputTokens: 'Output Token Limit',
        topK: 'Top K',
        frequencyPenalty: 'Frequency Penalty',
        presencePenalty: 'Presence Penalty',
        thinking: 'Thinking',
        reasoningLevel: 'Reasoning level',
        thinkingToggleDescription: 'Enable or disable extended reasoning for this model.',
        thinkingEffortDescription: 'Choose how much reasoning this model performs.',
        thinkingEffort: {
          low: 'Low',
          medium: 'Medium',
          high: 'High',
        },
      },
      status: {
        operationFailed: 'Model operation failed',
        preparingExecutionProviders: 'Preparing execution providers',
        downloadingExecutionProviders: 'Downloading execution providers',
        executionProviderProgress: '{{provider}} · {{current}}/{{total}} · {{progress}}%',
        refreshingCatalog: 'Refreshing model catalog',
        savingSelection: 'Saving applied model',
        selectModel: 'No model selected',
        applied: 'This model is applied and loaded',
        availableLocally: 'This variant is available locally',
        downloadRequired: 'This variant must be downloaded',
      },
    },
    modelManager: {
      title: 'Manage Models',
      description: 'Inspect, load, and remove cached model variants.',
      refresh: 'Refresh',
      openModelCacheFolder: 'Open Model Cache Folder',
      searchPlaceholder: 'Search cached models and variants…',
      noSearchResults: 'No matching cached models or variants.',
      cacheSummary: '{{count}} cached variants · {{size}}',
      emptyTitle: 'No cached models',
      emptyDescription: 'Download a model from Home to manage it here.',
      variantCount: '{{count}} variants',
      loaded: 'Loaded',
      cached: 'Cached',
      metadataUnavailable: 'Details unavailable',
      unload: 'Unload',
      delete: 'Delete',
      close: 'Close',
      deleteConfirm: {
        title: 'Delete cached model?',
        description:
          'This removes the local files for {{model}} · {{variant}}. The model can be downloaded again later.',
        appliedWarning:
          'This variant will remain selected, but it will no longer load automatically until it is downloaded again.',
        cancel: 'Cancel',
        confirm: 'Delete cached files',
      },
    },
  },
  profile: {
    title: 'User Profile',
    description:
      'Personalize how the assistant understands your role, writing style, and preferences.',
    unavailable: 'Profile settings are unavailable.',
    personalContext: {
      title: 'Personal context',
      description: 'Provide relevant background that can help the assistant understand your work.',
      label: 'Background and responsibilities',
      placeholder:
        'Describe your role, responsibilities, areas of expertise, and relevant context.',
    },
    responseGuidelines: {
      title: 'Response guidelines',
      description: 'Define how the assistant should structure and present its responses.',
      label: 'Communication and writing guidance',
      placeholder: 'Describe your preferred tone, level of detail, structure, and terminology.',
    },
    save: 'Save',
  },
  shortcuts: {
    title: 'Shortcuts',
    description: 'Review and customize the keyboard shortcuts used across Local Text Assistant.',
    unavailable: 'Shortcut settings are unavailable.',
    card: {
      title: 'Keyboard shortcuts',
      description: 'Select any shortcut below to record a new key combination.',
    },
    activation: {
      title: 'Global',
      label: 'Activation',
    },
    actions: {
      items: {
        explain: 'Explain',
        translate: 'Translate',
        polish: 'Polish',
        shorten: 'Shorten',
        expand: 'Expand',
        summarize: 'Summarize',
        ask: 'Ask',
        draft: 'Draft',
        continue: 'Continue',
      },
    },
    groups: {
      reading: {
        title: 'Reading',
      },
      writing: {
        title: 'Writing',
      },
    },
    captureLabel: 'Change {{shortcut}}',
    recording: 'Press shortcut',
    captureUnavailable: 'Could not start shortcut recording.',
    captureRestoreFailed: 'Could not restore the global activation shortcut.',
    reset: 'Reset to default',
    resetLabel: 'Reset {{shortcut}} to default',
  },
  settings: {
    title: 'Settings',
    description: 'Configure application preferences for this device.',
    groups: {
      general: {
        title: 'General',
        description: 'Choose the application language.',
      },
      assistant: {
        title: 'Assistant behavior',
        description: 'Configure writing safeguards and when autocomplete starts.',
      },
      advanced: {
        title: 'Advanced',
        description: 'Connections, context capture limits, and storage locations.',
      },
    },
    language: {
      title: 'Language',
      description: 'Choose the language used throughout the application.',
      label: 'Display language',
      english: 'English',
      japanese: '日本語',
    },
    browserExtension: {
      title: 'Browser Extension',
      description: 'Allow installed browser extensions to connect to this desktop application.',
      port: 'Connection port',
      portDescription:
        'Use the same port in the browser extension. Default: {{port}}. Valid range: 1024–65535.',
      useDefault: 'Reset',
    },
    autocomplete: {
      title: 'Text autocomplete',
      description: 'Configure when native inline suggestions are requested after typing.',
      delayLabel: 'Trigger delay (milliseconds)',
      delayDescription:
        'Lower values request suggestions more frequently. The default delay is 500 ms.',
    },
    writing: {
      title: 'Writing results',
      description: 'Configure safety reminders shown before writing generated text.',
      longTextWarning: {
        enabledLabel: 'Warn about long results',
        enabledDescription:
          'Show a warning without blocking Accept. Turn this off to remove the warning limit.',
        limitLabel: 'Long result threshold (characters)',
        limitDescription:
          'Results longer than this show a reminder that Shift+Tab copies the text. Default: {{count}}.',
      },
    },
    contextCapture: {
      title: 'Context capture',
      description:
        'Control how much text, accessibility structure, and browser page context may be read.',
      unlimited: {
        label: 'Unlimited context capture',
        description: 'Remove all application-level text, structure, and browser page limits.',
      },
      fields: {
        selectedTextLimit: 'Selected text (characters)',
        inputTextLimit: 'Input text (characters)',
        surroundingTextLimit: 'Surrounding text per side (characters)',
        documentTextLimit: 'Accessible document text (characters)',
        accessibilityTreeNodeLimit: 'Window structure (nodes)',
        accessibilityTreeDepthLimit: 'Window structure depth',
        accessibilityTreeTextLimit: 'Window structure text (characters)',
        browserPageSizeLimitMiB: 'Browser page context (MiB)',
        browserPageNodeLimit: 'Browser page structure (nodes)',
      },
      descriptions: {
        selectedTextLimit: 'Maximum selected text captured for an action. Default: 32,768.',
        inputTextLimit: 'Maximum complete editable-field text captured. Default: 32,768.',
        surroundingTextLimit:
          'Maximum text captured on each side of the selection or caret. Default: 8,192. Use 0 to disable.',
        documentTextLimit:
          'Maximum text captured from the accessible document. Default: 32,768. Use 0 to disable.',
        accessibilityTreeNodeLimit:
          'Maximum controls captured from the current window accessibility structure. Default: 512. Use 0 to disable.',
        accessibilityTreeDepthLimit:
          'Maximum parent-child depth captured from the current window. Default: 16. Use 0 to disable.',
        accessibilityTreeTextLimit:
          'Shared text budget for names, labels, descriptions, and values in the window structure. Default: 65,536. Use 0 to disable.',
        browserPageSizeLimitMiB: 'Maximum serialized browser page context. Default: 64 MiB.',
        browserPageNodeLimit: 'Maximum browser semantic nodes. Default: 100,000.',
      },
      resourceNotice: 'Larger limits can increase capture time and memory use.',
    },
    appData: {
      title: 'Application data',
      description: 'Foundry Local runtime data and other application files are stored here.',
      label: 'Application data directory',
      browse: 'Choose application data directory',
      migrating: 'Migrating…',
      modelCache: {
        label: 'Model cache directory',
        description:
          'Downloaded models are stored under application data by default. Choose another directory to keep the cache separately.',
        browse: 'Choose model cache directory',
        useDefault: 'Use app data default',
        restart: {
          title: 'Change model cache directory?',
          description: 'The application will restart and use the selected directory.',
          moveExistingDescription: 'Move existing model cache',
          cancel: 'Cancel',
          confirm: 'Save and restart',
          restarting: 'Restarting…',
        },
      },
      restart: {
        title: 'Migrate application data?',
        description:
          'The current application data will be copied to the new directory. The application will restart after migration.',
        cancel: 'Cancel',
        confirm: 'Migrate and restart',
      },
    },
  },
  placeholder: {
    connected: 'This space is ready for the real controls and data when the feature is connected.',
  },
  nativeHelper: {
    restarting: 'Restarting Windows integration…',
    restored: 'Windows integration restored.',
    warnings: {
      hotkeyUnavailable: {
        title: 'Global shortcut conflicts with another application',
        description:
          'The shortcut was saved, but Local Text Assistant cannot register it while another application is using the same key combination.',
      },
    },
    errors: {
      helperNotFound: 'The Windows native helper could not be found.',
      helperInitializationFailed: 'The Windows native helper could not be initialized.',
      hookInstallFailed: 'Windows input monitoring could not be started.',
      captureWorkerUnresponsive: 'The active application stopped responding to context capture.',
      helperExited: 'The Windows native helper stopped unexpectedly.',
      unknown: 'The Windows native integration is unavailable.',
    },
  },
} as const
