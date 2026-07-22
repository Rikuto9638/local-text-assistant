import { Sparkles } from 'lucide-react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { SidebarTrigger } from '@renderer/components/ui/sidebar'

export function AppTitlebar(): React.JSX.Element {
  const { i18n, t } = useTranslation()

  useEffect(() => {
    document.title = t('app.name')
    document.documentElement.lang = i18n.resolvedLanguage ?? 'en'
  }, [i18n.resolvedLanguage, t])

  return (
    <header className="app-titlebar z-30 h-12 shrink-0 bg-titlebar backdrop-blur-md">
      <div className="app-titlebar-safe-area flex h-12 min-w-0 items-center gap-3 px-3 sm:px-4">
        <div className="flex min-w-0 shrink-0 items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-[11px] bg-primary text-primary-foreground shadow-[0_3px_12px_oklch(0.585_0.2_276/0.2)]">
            <Sparkles aria-hidden="true" className="size-4.5" />
          </div>
          <span className="truncate text-sm font-semibold tracking-[-0.01em] text-foreground">
            {t('app.name')}
          </span>
        </div>

        <div className="app-titlebar-interactive flex shrink-0 items-center">
          <SidebarTrigger
            aria-label={t('sidebar.toggle')}
            className="text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          />
        </div>
      </div>
    </header>
  )
}
