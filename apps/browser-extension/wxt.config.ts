import { defineConfig } from 'wxt'

export default defineConfig({
  srcDir: 'src',
  manifest: ({ browser }) => ({
    name: 'Local Text Assistant',
    description: 'Browser extension for Local Text Assistant',
    permissions: ['alarms', 'storage', 'tabs', 'webNavigation'],
    host_permissions: ['<all_urls>'],
    incognito: browser === 'chrome' ? 'split' : 'not_allowed',
    ...(browser === 'chrome'
      ? {
          minimum_chrome_version: '116',
        }
      : {}),
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'browser-extension@local-text-assistant',
              strict_min_version: '140.0',
              data_collection_permissions: {
                required: ['browsingActivity', 'websiteContent', 'websiteActivity'],
              },
            },
          },
        }
      : {}),
  }),
})
