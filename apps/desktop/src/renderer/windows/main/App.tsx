import { Outlet } from '@tanstack/react-router'

import { ScrollArea } from '@renderer/components/ui/scroll-area'
import { SidebarInset, SidebarProvider } from '@renderer/components/ui/sidebar'
import { Toaster } from '@renderer/components/ui/sonner'
import { TooltipProvider } from '@renderer/components/ui/tooltip'

import { AppSidebar } from './components/app-sidebar'
import { AppTitlebar } from './components/app-titlebar'

function App(): React.JSX.Element {
  return (
    <TooltipProvider delay={350}>
      <SidebarProvider className="relative h-full min-h-0 flex-col overflow-hidden bg-background">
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
