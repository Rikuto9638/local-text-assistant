import {
  FolderOpen,
  HardDrive,
  Languages,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  Save,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SettingOperationStatus } from '@renderer/components/settings/setting-operation-status'
import { Button } from '@renderer/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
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
import { Label } from '@renderer/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@renderer/components/ui/select'
import { useSettingsStore } from '@renderer/stores/settings-store'
import type { AppLanguage } from '@shared/contracts/settings'

import { useModelDirectoryDraftStore } from '../model-directory-draft-store'

type RestartRequest = {
  previousDirectory: string
  nextDirectory: string
}

function isAbsoluteWindowsPath(value: string): boolean {
  const directory = value.trim()
  const hasDriveRoot =
    directory.length >= 3 &&
    /^[a-zA-Z]$/.test(directory[0] ?? '') &&
    directory[1] === ':' &&
    (directory[2] === '\\' || directory[2] === '/')

  if (hasDriveRoot) {
    return true
  }

  if (!directory.startsWith('\\\\')) {
    return false
  }

  return directory
    .slice(2)
    .split(/[\\/]+/)
    .filter(Boolean).length >= 2
}

function normalizeWindowsPathForComparison(value: string): string {
  const normalized = value.trim().split('/').join('\\')
  let end = normalized.length

  while (end > 3 && normalized[end - 1] === '\\') {
    end -= 1
  }

  return normalized.slice(0, end).toLocaleLowerCase()
}

function areWindowsPathsEquivalent(left: string, right: string): boolean {
  return normalizeWindowsPathForComparison(left) === normalizeWindowsPathForComparison(right)
}

export function SettingsPage(): React.JSX.Element {
  const { t } = useTranslation()
  const [isSelectingDirectory, setIsSelectingDirectory] = useState(false)
  const [directoryError, setDirectoryError] = useState<string | null>(null)
  const [restartRequest, setRestartRequest] = useState<RestartRequest | null>(null)
  const [isRestarting, setIsRestarting] = useState(false)
  const committedSettings = useSettingsStore((state) => state.committedSettings)
  const languageOperation = useSettingsStore((state) => state.operations.language)
  const directoryOperation = useSettingsStore(
    (state) => state.operations['models.storageDirectory'],
  )
  const saveLanguage = useSettingsStore((state) => state.saveLanguage)
  const saveModelStorageDirectory = useSettingsStore(
    (state) => state.saveModelStorageDirectory,
  )
  const modelDirectory = useModelDirectoryDraftStore((state) => state.modelDirectory)
  const directoryDraftInitialized = useModelDirectoryDraftStore((state) => state.initialized)
  const initializeModelDirectory = useModelDirectoryDraftStore(
    (state) => state.initializeModelDirectory,
  )
  const setModelDirectory = useModelDirectoryDraftStore((state) => state.setModelDirectory)
  const resetModelDirectory = useModelDirectoryDraftStore((state) => state.resetModelDirectory)

  useEffect(() => {
    if (!committedSettings) {
      return
    }

    initializeModelDirectory(committedSettings.models.storageDirectory)
  }, [committedSettings, initializeModelDirectory])

  const handleSelectDirectory = async (): Promise<void> => {
    setIsSelectingDirectory(true)
    setDirectoryError(null)

    try {
      const directory = await renderer.settings.selectModelDirectory()

      if (directory !== null) {
        setModelDirectory(directory)
      }
    } catch (error) {
      console.error('Failed to select the model storage directory', error)
      setDirectoryError(t('settings.storage.selectError'))
    } finally {
      setIsSelectingDirectory(false)
    }
  }

  const handleLanguageChange = (value: string | null): void => {
    if (value !== 'en' && value !== 'ja') {
      return
    }

    const nextLanguage: AppLanguage = value
    void saveLanguage(nextLanguage).catch(() => undefined)
  }

  if (!committedSettings) {
    return (
      <section className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Application settings are unavailable.
      </section>
    )
  }

  const language = committedSettings.language
  const committedDirectory = committedSettings.models.storageDirectory
  const trimmedDraftDirectory = modelDirectory.trim()
  const isSavingLanguage = languageOperation.status === 'saving'
  const isSavingDirectory = directoryOperation.status === 'saving'
  const directoryValidationError = !directoryDraftInitialized
    ? null
    : !trimmedDraftDirectory
      ? t('settings.storage.pathRequired')
      : !isAbsoluteWindowsPath(trimmedDraftDirectory)
        ? t('settings.storage.absolutePathRequired')
        : null
  const hasDirectoryChanges =
    directoryDraftInitialized &&
    !areWindowsPathsEquivalent(trimmedDraftDirectory, committedDirectory)

  const handleApplyDirectory = (): void => {
    if (directoryValidationError || !hasDirectoryChanges) {
      return
    }

    setDirectoryError(null)
    setRestartRequest({
      previousDirectory: committedDirectory,
      nextDirectory: trimmedDraftDirectory,
    })
  }

  const handleDeclineRestart = (): void => {
    const previousDirectory = restartRequest?.previousDirectory ?? committedDirectory
    setRestartRequest(null)
    resetModelDirectory(previousDirectory)
    setDirectoryError(null)
  }

  const handleConfirmRestart = async (): Promise<void> => {
    if (!restartRequest || isRestarting) {
      return
    }

    setIsRestarting(true)
    setDirectoryError(null)

    try {
      const settings = await saveModelStorageDirectory(restartRequest.nextDirectory)
      resetModelDirectory(settings.models.storageDirectory)
      await renderer.app.restart()
    } catch {
      setIsRestarting(false)
    }
  }

  const handleResetDirectory = (): void => {
    resetModelDirectory(committedDirectory)
    setDirectoryError(null)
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
              <div className="max-w-md space-y-2">
                <Label htmlFor="language-select">{t('settings.language.label')}</Label>
                <Select
                  value={language}
                  disabled={isSavingLanguage}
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
                <SettingOperationStatus
                  status={languageOperation.status}
                  error={languageOperation.error}
                  className="max-w-full"
                />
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
                  <CardTitle className="font-semibold">{t('settings.storage.title')}</CardTitle>
                  <CardDescription>{t('settings.storage.description')}</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <Label htmlFor="model-directory">{t('settings.storage.label')}</Label>
                <InputGroup>
                  <InputGroupInput
                    id="model-directory"
                    value={modelDirectory}
                    disabled={isSavingDirectory || isRestarting}
                    onChange={(event) => {
                      setDirectoryError(null)
                      setModelDirectory(event.target.value)
                    }}
                    autoComplete="off"
                    spellCheck={false}
                    className="font-mono text-xs"
                    aria-invalid={Boolean(directoryValidationError || directoryError)}
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      size="icon-xs"
                      onClick={() => void handleSelectDirectory()}
                      disabled={isSelectingDirectory || isSavingDirectory || isRestarting}
                      aria-label={t(
                        isSelectingDirectory
                          ? 'settings.storage.selectingDirectory'
                          : 'settings.storage.chooseDirectory',
                      )}
                      title={t(
                        isSelectingDirectory
                          ? 'settings.storage.selectingDirectory'
                          : 'settings.storage.chooseDirectory',
                      )}
                    >
                      <FolderOpen aria-hidden="true" />
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
                {directoryError || directoryValidationError ? (
                  <p role="alert" className="text-xs text-destructive">
                    {directoryError ?? directoryValidationError}
                  </p>
                ) : (
                  <p className="text-xs leading-5 text-muted-foreground">
                    {t('settings.storage.pathHelp')}
                  </p>
                )}
              </div>
            </CardContent>
            <CardFooter className="flex flex-wrap items-center gap-2 border-t">
              <SettingOperationStatus
                status={directoryOperation.status}
                error={directoryOperation.error}
                className="mr-auto max-w-full"
              />
              <Button
                type="button"
                variant="outline"
                disabled={!hasDirectoryChanges || isSavingDirectory || isRestarting}
                onClick={handleResetDirectory}
              >
                <RotateCcw aria-hidden="true" className="size-4" />
                {t('settings.storage.reset')}
              </Button>
              <Button
                type="button"
                disabled={
                  !hasDirectoryChanges ||
                  Boolean(directoryValidationError) ||
                  isSavingDirectory ||
                  isRestarting
                }
                onClick={handleApplyDirectory}
              >
                <Save aria-hidden="true" className="size-4" />
                {t('settings.storage.apply')}
              </Button>
            </CardFooter>
          </Card>
        </div>
      </section>

      <Dialog
        open={restartRequest !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !isRestarting) {
            handleDeclineRestart()
          }
        }}
      >
        <DialogContent className="max-w-md" showCloseButton={!isRestarting}>
          <DialogHeader>
            <DialogTitle>{t('settings.storage.restartConfirm.title')}</DialogTitle>
            <DialogDescription>
              {t('settings.storage.restartConfirm.description')}
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border bg-muted/45 p-3.5">
            <p className="text-[11px] font-medium text-muted-foreground">
              {t('settings.storage.restartConfirm.directory')}
            </p>
            <p className="mt-1.5 break-all font-mono text-xs font-semibold text-foreground">
              {restartRequest?.nextDirectory ?? ''}
            </p>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isRestarting}
              onClick={handleDeclineRestart}
            >
              {t('settings.storage.restartConfirm.cancel')}
            </Button>
            <Button
              type="button"
              disabled={isRestarting}
              onClick={() => void handleConfirmRestart()}
            >
              {isRestarting ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <RefreshCw aria-hidden="true" className="size-4" />
              )}
              {t(
                isRestarting
                  ? 'settings.storage.restartConfirm.restarting'
                  : 'settings.storage.restartConfirm.confirm',
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
