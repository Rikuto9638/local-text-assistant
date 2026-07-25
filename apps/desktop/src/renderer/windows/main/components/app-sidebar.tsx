import { Link, useRouterState } from '@tanstack/react-router'
import { FlaskConical, Home, Keyboard, Settings, UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from '@renderer/components/ui/sidebar'

const navigationItems = [
  { to: '/', labelKey: 'navigation.home', icon: Home },
  { to: '/playground', labelKey: 'navigation.playground', icon: FlaskConical },
  { to: '/profile', labelKey: 'navigation.profile', icon: UserRound },
  { to: '/shortcuts', labelKey: 'navigation.shortcuts', icon: Keyboard },
  { to: '/settings', labelKey: 'navigation.settings', icon: Settings },
]

export function AppSidebar(props: React.ComponentProps<typeof Sidebar>): React.JSX.Element {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const { t } = useTranslation()

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {navigationItems.map((item) => {
                const Icon = item.icon
                const label = t(item.labelKey)

                return (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton
                      isActive={pathname === item.to}
                      render={<Link to={item.to} />}
                      tooltip={label}
                    >
                      <Icon aria-hidden="true" />
                      <span>{label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarRail aria-label={t('sidebar.resizeOrToggle')} title={t('sidebar.resizeOrToggle')} />
    </Sidebar>
  )
}
