import { Keyboard } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { PagePlaceholder } from '../components/page-placeholder'

export function ShortcutsPage(): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <PagePlaceholder
      title={t('shortcuts.title')}
      description={t('shortcuts.description')}
      placeholder={t('shortcuts.placeholder')}
      icon={Keyboard}
    />
  )
}
