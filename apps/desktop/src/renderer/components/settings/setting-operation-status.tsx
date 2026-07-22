import { Check, CircleAlert, LoaderCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@renderer/lib/utils'
import type { SaveStatus } from '@renderer/stores/settings-store'

type SettingOperationStatusProps = {
  status: SaveStatus
  error: string | null
  className?: string
}

export function SettingOperationStatus({
  status,
  error,
  className,
}: SettingOperationStatusProps): React.JSX.Element | null {
  const { t } = useTranslation()

  if (status === 'idle') {
    return null
  }

  if (status === 'saving') {
    return (
      <span
        role="status"
        aria-live="polite"
        className={cn(
          'inline-flex min-w-0 items-center gap-1 text-[11px] font-medium text-muted-foreground',
          className,
        )}
      >
        <LoaderCircle aria-hidden="true" className="size-3 shrink-0 animate-spin" />
        <span>{t('common.saveStatus.saving')}</span>
      </span>
    )
  }

  if (status === 'saved') {
    return (
      <span
        role="status"
        aria-live="polite"
        className={cn(
          'inline-flex min-w-0 items-center gap-1 text-[11px] font-medium text-green-600',
          className,
        )}
      >
        <Check aria-hidden="true" className="size-3 shrink-0" />
        <span>{t('common.saveStatus.saved')}</span>
      </span>
    )
  }

  const message = error ?? t('common.saveStatus.error')

  return (
    <span
      role="alert"
      title={message}
      className={cn(
        'inline-flex min-w-0 items-center gap-1 text-[11px] font-medium text-destructive',
        className,
      )}
    >
      <CircleAlert aria-hidden="true" className="size-3 shrink-0" />
      <span className="truncate">{message}</span>
    </span>
  )
}
