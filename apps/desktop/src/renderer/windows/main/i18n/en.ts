export const en = {
  app: {
    name: 'Local Text Assistant',
  },
  common: {
    saveStatus: {
      saving: 'Saving…',
      saved: 'Saved',
      error: 'Failed to save.',
    },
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
    running: 'Running',
    enableAssistant: 'Enable assistant',
    on: 'ON',
    off: 'OFF',
    featureToggles: {
      title: 'Features',
      description: 'Turn individual assistant capabilities on or off.',
    },
    features: {
      autocomplete: {
        name: 'Text Autocomplete',
        description: 'Complete sentences naturally while you type.',
      },
      selectedText: {
        name: 'Selected Text Actions',
        description: 'Rewrite, summarize, or transform selected text.',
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
      foundryLocal: 'Foundry Local',
      modelStatus: 'Model Status',
      currentModel: 'Current Model',
      variant: 'Variant',
      ready: 'Ready',
      loaded: 'Loaded',
    },
    model: {
      title: 'Model Selection',
      description: 'Choose the local model and execution variant',
      modelLabel: 'Model',
      variantLabel: 'Variant',
      readyToApply: 'Ready to apply',
      readiness: 'Model readiness: {{percent}}%',
      available: 'The selected model is available locally. No download is required.',
      manage: 'Manage Models',
      apply: 'Apply',
    },
  },
  profile: {
    title: 'User Profile',
    description:
      'Personalize how the assistant understands your role, writing style, and preferences.',
    placeholder: 'Profile controls will appear here',
  },
  shortcuts: {
    title: 'Shortcuts',
    description: 'Review and customize the keyboard shortcuts used across Local Text Assistant.',
    placeholder: 'Shortcut controls will appear here',
  },
  settings: {
    title: 'Settings',
    description: 'Configure application preferences for this device.',
    language: {
      title: 'Language',
      description: 'Choose the language used throughout the application.',
      label: 'Display language',
      english: 'English',
      japanese: 'Japanese',
    },
    storage: {
      title: 'Model storage',
      description: 'Choose where downloaded local models will be stored.',
      label: 'Model storage directory',
      chooseDirectory: 'Choose model storage directory',
      selectingDirectory: 'Opening directory picker',
      selectError: 'The directory picker could not be opened. Please try again.',
    },
  },
  placeholder: {
    connected: 'This space is ready for the real controls and data when the feature is connected.',
  },
} as const
