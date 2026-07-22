import { UserRound } from 'lucide-react'

import { PagePlaceholder } from '../components/page-placeholder'

export function ProfilePage(): React.JSX.Element {
  return (
    <PagePlaceholder
      title="User Profile"
      description="Personalize how the assistant understands your role, writing style, and preferences."
      placeholder="Profile controls will appear here"
      icon={UserRound}
    />
  )
}
