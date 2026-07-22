import type { LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Card, CardContent } from '@renderer/components/ui/card'

type PagePlaceholderProps = {
  title: string
  description: string
  placeholder: string
  icon: LucideIcon
}

export function PagePlaceholder({
  title,
  description,
  placeholder,
  icon: Icon,
}: PagePlaceholderProps): React.JSX.Element {
  const { t } = useTranslation()

  return (
    <section className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground md:text-[28px]">
          {title}
        </h1>
        <p className="max-w-2xl text-sm leading-6 text-muted-foreground">{description}</p>
      </div>

      <Card className="min-h-72 justify-center rounded-2xl border border-border/75 bg-card shadow-[0_8px_24px_rgb(51_65_85/0.035)] ring-0">
        <CardContent className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-accent text-primary">
            <Icon aria-hidden="true" className="size-5" />
          </div>
          <h2 className="text-base font-semibold text-foreground">{placeholder}</h2>
          <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
            {t('placeholder.connected')}
          </p>
        </CardContent>
      </Card>
    </section>
  )
}
