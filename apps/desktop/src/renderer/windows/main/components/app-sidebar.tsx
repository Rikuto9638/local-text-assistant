import { Link, useRouterState } from '@tanstack/react-router'
import { Home, Keyboard, Settings, UserRound } from 'lucide-react'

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
  { to: '/', title: 'Home', icon: Home },
  { to: '/profile', title: 'User Profile', icon: UserRound },
  { to: '/shortcuts', title: 'Shortcuts', icon: Keyboard },
  { to: '/settings', title: 'Settings', icon: Settings },
]

export function AppSidebar(props: React.ComponentProps<typeof Sidebar>): React.JSX.Element {
  const pathname = useRouterState({ select: (state) => state.location.pathname })

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {navigationItems.map((item) => {
                const Icon = item.icon

                return (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton
                      isActive={pathname === item.to}
                      render={<Link to={item.to} />}
                      tooltip={item.title}
                    >
                      <Icon aria-hidden="true" />
                      <span>{item.title}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  )
}
