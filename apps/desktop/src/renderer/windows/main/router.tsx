import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'

import App from './App'
import { HomePage } from './pages/home-page'
import { PlaygroundPage } from './pages/playground-page'
import { ProfilePage } from './pages/profile-page'
import { SettingsPage } from './pages/settings-page'
import { ShortcutsPage } from './pages/shortcuts-page'

const routePaths = {
  home: '/',
  playground: 'playground',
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

const playgroundRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: routePaths.playground,
  component: PlaygroundPage,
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

const routeTree = rootRoute.addChildren([
  homeRoute,
  playgroundRoute,
  profileRoute,
  shortcutsRoute,
  settingsRoute,
])

export const router = createRouter({
  routeTree,
  history: createMemoryHistory({ initialEntries: ['/'] }),
})
