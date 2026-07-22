import { Settings } from 'lucide-react'

import { PagePlaceholder } from '../components/page-placeholder'

export function SettingsPage(): React.JSX.Element {
  return (
    <PagePlaceholder
      title="Settings"
      description="Configure application behavior and advanced assistant preferences."
      placeholder="Application settings will appear here"
      icon={Settings}
    />
  )
}
