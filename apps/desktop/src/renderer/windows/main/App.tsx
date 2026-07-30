import { useCallback, useRef, useState } from 'react'
import { Outlet } from '@tanstack/react-router'

import { ScrollArea } from '@renderer/components/ui/scroll-area'
import { SidebarInset, SidebarProvider } from '@renderer/components/ui/sidebar'
import { Toaster } from '@renderer/components/ui/sonner'
import { TooltipProvider } from '@renderer/components/ui/tooltip'
import { useSettingsStore } from '@renderer/stores/settings-store'

import { AppSidebar } from './components/app-sidebar'
import { AppTitlebar } from './components/app-titlebar'

function App(): React.JSX.Element {
  const saveSidebarOpen = useSettingsStore((state) => state.saveSidebarOpen)
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    const open = useSettingsStore.getState().committedSettings?.ui.sidebarOpen
    if (open === undefined) {
      throw new Error('Committed sidebar state is unavailable.')
    }
    return open
  })
  const saveGeneration = useRef(0)

  const handleSidebarOpenChange = useCallback(
    (open: boolean) => {
      const generation = saveGeneration.current + 1
      saveGeneration.current = generation
      setSidebarOpen(open)

      void saveSidebarOpen(open).catch(() => {
        if (saveGeneration.current !== generation) {
          return
        }

        const committedOpen = useSettingsStore.getState().committedSettings?.ui.sidebarOpen
        if (committedOpen !== undefined) {
          setSidebarOpen(committedOpen)
        }
      })
    },
    [saveSidebarOpen],
  )

  return (
    <TooltipProvider delay={350}>
      <SidebarProvider
        open={sidebarOpen}
        onOpenChange={handleSidebarOpenChange}
        className="relative h-full min-h-0 flex-col overflow-hidden bg-background"
      >
        <AppTitlebar />
        <div className="relative flex min-h-0 w-full flex-1 overflow-hidden">
          <AppSidebar />
          <SidebarInset className="min-h-0 min-w-0 overflow-hidden bg-background transition-[width] duration-200 ease-linear">
            <ScrollArea className="@container/main min-h-0 min-w-0 w-full flex-1 overflow-hidden">
              <div className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-5 md:px-6 md:py-7 lg:px-8">
                <Outlet />
              </div>
            </ScrollArea>
          </SidebarInset>
        </div>
        <Toaster position="bottom-right" />
      </SidebarProvider>
    </TooltipProvider>
  )
}

export default App
