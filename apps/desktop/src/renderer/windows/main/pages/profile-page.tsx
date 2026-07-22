import { UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { PagePlaceholder } from '../components/page-placeholder'

export function ProfilePage(): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <PagePlaceholder
      title={t('profile.title')}
      description={t('profile.description')}
      placeholder={t('profile.placeholder')}
      icon={UserRound}
    />
  )
}
