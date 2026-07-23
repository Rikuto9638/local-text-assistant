import { FolderOpen, HardDrive, Languages, LoaderCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@renderer/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@renderer/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@renderer/components/ui/dialog'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@renderer/components/ui/input-group'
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
  const [appDataDraft, setAppDataDraft] = useState('')
  const [pendingAppData, setPendingAppData] = useState<string | null>(null)
  const [isCheckingAppData, setIsCheckingAppData] = useState(false)
  const [isMigratingAppData, setIsMigratingAppData] = useState(false)
  const canDismissAppDataDialog = useRef(false)
  const committedSettings = useSettingsStore((state) => state.committedSettings)
  const languageOperation = useSettingsStore((state) => state.operations.language)
  const saveLanguage = useSettingsStore((state) => state.saveLanguage)
  const appDataDirectory = useModelsStore((state) => state.runtimeSnapshot.appDataDirectory)

  useEffect(() => {
    setAppDataDraft(appDataDirectory)
  }, [appDataDirectory])

  const handleLanguageChange = (value: string | null): void => {
    if (value !== 'en' && value !== 'ja') {
      return
    }

    void saveLanguage(value).catch(() => undefined)
  }

  const requestAppDataChange = async (directory: string): Promise<void> => {
    const candidate = directory.trim()
    if (candidate === appDataDirectory) {
      setAppDataDraft(appDataDirectory)
      return
    }

    setIsCheckingAppData(true)
    try {
      await renderer.app.validateAppDataDirectory(candidate)
      canDismissAppDataDialog.current = false
      setPendingAppData(candidate)
    } catch (error) {
      setAppDataDraft(appDataDirectory)
      toast.error(formatError(error, 'The application data cannot be migrated.'))
    } finally {
      setIsCheckingAppData(false)
    }
  }

  const handleSelectAppData = async (): Promise<void> => {
    try {
      const directory = await renderer.app.selectAppDataDirectory()
      if (directory) {
        setAppDataDraft(directory)
        await requestAppDataChange(directory)
      }
    } catch (error) {
      setAppDataDraft(appDataDirectory)
      toast.error(formatError(error, 'Failed to select the application data directory.'))
    }
  }

  const handleCancelAppDataChange = (): void => {
    canDismissAppDataDialog.current = false
    setPendingAppData(null)
    setAppDataDraft(appDataDirectory)
  }

  const handleConfirmAppDataChange = async (): Promise<void> => {
    if (!pendingAppData) {
      return
    }

    canDismissAppDataDialog.current = false
    setIsMigratingAppData(true)
    try {
      await renderer.app.setAppDataDirectory(pendingAppData)
      setPendingAppData(null)
    } catch (error) {
      setPendingAppData(null)
      setAppDataDraft(appDataDirectory)
      toast.error(formatError(error, 'Failed to migrate the application data directory.'))
    } finally {
      setIsMigratingAppData(false)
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
    <>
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
              <div className="max-w-md">
                <Select
                  value={committedSettings.language}
                  disabled={languageOperation.status === 'saving'}
                  onValueChange={handleLanguageChange}
                >
                  <SelectTrigger
                    id="language-select"
                    className="w-full"
                    aria-label={t('settings.language.label')}
                  >
                    <SelectValue>
                      {(value) =>
                        value === 'ja'
                          ? t('settings.language.japanese')
                          : t('settings.language.english')
                      }
                    </SelectValue>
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
            <CardContent>
              <InputGroup>
                <InputGroupInput
                  id="app-data-directory"
                  aria-label={t('settings.appData.label')}
                  value={appDataDraft}
                  disabled={isCheckingAppData || isMigratingAppData}
                  className="font-mono text-xs"
                  onChange={(event) => setAppDataDraft(event.target.value)}
                  onBlur={() => {
                    if (!pendingAppData && !isCheckingAppData && !isMigratingAppData) {
                      void requestAppDataChange(appDataDraft)
                    }
                  }}
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    disabled={isCheckingAppData || isMigratingAppData}
                    aria-label={t('settings.appData.browse')}
                    title={t('settings.appData.browse')}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => void handleSelectAppData()}
                  >
                    {isCheckingAppData ? (
                      <LoaderCircle aria-hidden="true" className="animate-spin" />
                    ) : (
                      <FolderOpen aria-hidden="true" />
                    )}
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
            </CardContent>
          </Card>
        </div>
      </section>

      <Dialog
        open={pendingAppData !== null}
        onOpenChange={(open) => {
          if (!open && canDismissAppDataDialog.current && !isMigratingAppData) {
            handleCancelAppDataChange()
          }
        }}
        onOpenChangeComplete={(open) => {
          canDismissAppDataDialog.current = open
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{t('settings.appData.restart.title')}</DialogTitle>
            <DialogDescription>{t('settings.appData.restart.description')}</DialogDescription>
          </DialogHeader>
          <p className="break-all rounded-md border bg-muted/45 px-3 py-2 font-mono text-xs text-foreground">
            {pendingAppData}
          </p>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isMigratingAppData}
              onClick={handleCancelAppDataChange}
            >
              {t('settings.appData.restart.cancel')}
            </Button>
            <Button
              type="button"
              disabled={isMigratingAppData}
              onClick={() => void handleConfirmAppDataChange()}
            >
              {isMigratingAppData ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : null}
              {t(
                isMigratingAppData
                  ? 'settings.appData.migrating'
                  : 'settings.appData.restart.confirm',
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
