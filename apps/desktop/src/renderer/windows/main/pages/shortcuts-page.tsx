import { Keyboard } from 'lucide-react'

import { PagePlaceholder } from '../components/page-placeholder'

export function ShortcutsPage(): React.JSX.Element {
  return (
    <PagePlaceholder
      title="Shortcuts"
      description="Review and customize the keyboard shortcuts used across Local Text Assistant."
      placeholder="Shortcut controls will appear here"
      icon={Keyboard}
    />
  )
}
