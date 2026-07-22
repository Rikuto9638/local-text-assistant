import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

import { en } from './en'
import { ja } from './ja'

const i18nReady = i18n.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  supportedLngs: ['en', 'ja'],
  resources: {
    en: { translation: en },
    ja: { translation: ja },
  },
  interpolation: {
    escapeValue: false,
  },
})

export { i18n, i18nReady }
