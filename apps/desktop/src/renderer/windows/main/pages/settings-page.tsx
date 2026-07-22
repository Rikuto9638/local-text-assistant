import { FolderOpen, HardDrive, Languages } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SettingOperationStatus } from '@renderer/components/settings/setting-operation-status'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@renderer/components/ui/card'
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

export function SettingsPage(): React.JSX.Element {
  const { t } = useTranslation()
  const [isSelectingDirectory, setIsSelectingDirectory] = useState(false)
  const [directoryError, setDirectoryError] = useState<string | null>(null)
  const committedSettings = useSettingsStore((state) => state.committedSettings)
  const languageOperation = useSettingsStore((state) => state.operations.language)
  const saveLanguage = useSettingsStore((state) => state.saveLanguage)
  const modelDirectory = useModelDirectoryDraftStore((state) => state.modelDirectory)
  const setModelDirectory = useModelDirectoryDraftStore((state) => state.setModelDirectory)

  const handleSelectDirectory = async (): Promise<void> => {
    setIsSelectingDirectory(true)
    setDirectoryError(null)

    try {
      const directory = await window.assistant.selectModelDirectory()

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
  const isSavingLanguage = languageOperation.status === 'saving'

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
              <div className="space-y-1">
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
                  onChange={(event) => setModelDirectory(event.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  className="font-mono text-xs"
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    onClick={() => void handleSelectDirectory()}
                    disabled={isSelectingDirectory}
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
              {directoryError ? (
                <p role="alert" className="text-destructive text-xs">
                  {directoryError}
                </p>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
