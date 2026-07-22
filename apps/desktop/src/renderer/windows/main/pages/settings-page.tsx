import { Check, FolderOpen, HardDrive, Languages } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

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

import { type AppLanguage, useSettingsStore } from '../settings-store'

export function SettingsPage(): React.JSX.Element {
  const { i18n, t } = useTranslation()
  const [isSelectingDirectory, setIsSelectingDirectory] = useState(false)
  const [directoryError, setDirectoryError] = useState<string | null>(null)
  const language = useSettingsStore((state) => state.language)
  const modelDirectory = useSettingsStore((state) => state.modelDirectory)
  const setLanguage = useSettingsStore((state) => state.setLanguage)
  const setModelDirectory = useSettingsStore((state) => state.setModelDirectory)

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

  const handleLanguageChange = (value: string | null) => {
    if (value !== 'en' && value !== 'ja') {
      return
    }

    const nextLanguage: AppLanguage = value
    setLanguage(nextLanguage)
    void i18n.changeLanguage(nextLanguage)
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
        <Card className="rounded-2xl border border-border/75 bg-card shadow-[0_8px_24px_rgb(51_65_85/0.035)] ring-0">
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
              <Select value={language} onValueChange={handleLanguageChange}>
                <SelectTrigger id="language-select" className="w-full bg-background">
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

        <Card className="rounded-2xl border border-border/75 bg-card shadow-[0_8px_24px_rgb(51_65_85/0.035)] ring-0">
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
              <InputGroup className="bg-background">
                <InputGroupInput
                  id="model-directory"
                  value={modelDirectory}
                  onChange={(event) => setModelDirectory(event.target.value)}
                  aria-describedby="settings-auto-save"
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

      <p id="settings-auto-save" className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="flex size-5 items-center justify-center rounded-full bg-green-600/10 text-green-600">
          <Check aria-hidden="true" className="size-3" />
        </span>
        {t('settings.autoSave')}
      </p>
    </section>
  )
}
