import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'

import App from './App'
import { HomePage } from './pages/home-page'
import { ProfilePage } from './pages/profile-page'
import { SettingsPage } from './pages/settings-page'
import { ShortcutsPage } from './pages/shortcuts-page'

const routePaths = {
  home: '/',
  profile: 'profile',
  shortcuts: 'shortcuts',
  settings: 'settings',
}

const rootRoute = createRootRoute({ component: App })

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: routePaths.home,
  component: HomePage,
})

const profileRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: routePaths.profile,
  component: ProfilePage,
})

const shortcutsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: routePaths.shortcuts,
  component: ShortcutsPage,
})

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: routePaths.settings,
  component: SettingsPage,
})

const routeTree = rootRoute.addChildren([homeRoute, profileRoute, shortcutsRoute, settingsRoute])

export const router = createRouter({
  routeTree,
  history: createMemoryHistory({ initialEntries: ['/'] }),
})
