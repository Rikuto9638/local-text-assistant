import { FolderOpen, HardDrive, Languages } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@renderer/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@renderer/components/ui/card'
import { Label } from '@renderer/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@renderer/components/ui/select'
import { formatError } from '@renderer/lib/format-error'
import { useModelsStore } from '@renderer/stores/models-store'
import { useSettingsStore } from '@renderer/stores/settings-store'

export function SettingsPage(): React.JSX.Element {
  const { t } = useTranslation()
  const committedSettings = useSettingsStore((state) => state.committedSettings)
  const languageOperation = useSettingsStore((state) => state.operations.language)
  const saveLanguage = useSettingsStore((state) => state.saveLanguage)
  const appDataDirectory = useModelsStore((state) => state.runtimeSnapshot.appDataDirectory)
  const openAppDataDirectory = useModelsStore((state) => state.openAppDataDirectory)

  const handleLanguageChange = (value: string | null): void => {
    if (value !== 'en' && value !== 'ja') {
      return
    }

    void saveLanguage(value).catch(() => undefined)
  }

  const handleOpenAppData = async (): Promise<void> => {
    try {
      await openAppDataDirectory()
    } catch (error) {
      toast.error(formatError(error, 'Failed to open the application data directory.'))
    }
  }

  if (!committedSettings) {
    return (
      <section className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Application settings are unavailable.
      </section>
    )
  }

  return (
    <section className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground md:text-[28px]">
          {t('settings.title')}
        </h1>
        <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
          {t('settings.description')}
        </p>
      </div>

      <div className="grid gap-4">
        <Card>
          <CardHeader>
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Languages aria-hidden="true" className="size-[18px]" />
              </div>
              <div className="space-y-1">
                <CardTitle className="font-semibold">{t('settings.language.title')}</CardTitle>
                <CardDescription>{t('settings.language.description')}</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="max-w-md space-y-2">
              <Label htmlFor="language-select">{t('settings.language.label')}</Label>
              <Select
                value={committedSettings.language}
                disabled={languageOperation.status === 'saving'}
                onValueChange={handleLanguageChange}
              >
                <SelectTrigger id="language-select" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="en">{t('settings.language.english')}</SelectItem>
                  <SelectItem value="ja">{t('settings.language.japanese')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
                <HardDrive aria-hidden="true" className="size-[18px]" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <CardTitle className="font-semibold">{t('settings.appData.title')}</CardTitle>
                <CardDescription>{t('settings.appData.description')}</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            <Label>{t('settings.appData.label')}</Label>
            <p className="break-all rounded-md border bg-muted/45 px-3 py-2 font-mono text-xs text-foreground">
              {appDataDirectory || '—'}
            </p>
          </CardContent>
          <CardFooter className="justify-end border-t">
            <Button
              type="button"
              variant="outline"
              disabled={!appDataDirectory}
              onClick={() => void handleOpenAppData()}
            >
              <FolderOpen aria-hidden="true" className="size-4" />
              {t('settings.appData.open')}
            </Button>
          </CardFooter>
        </Card>
      </div>
    </section>
  )
}
