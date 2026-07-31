import {
  FolderOpen,
  HardDrive,
  Languages,
  LoaderCircle,
  RadioTower,
  RotateCcw,
  ScanText,
  Timer,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@renderer/components/ui/button'
import { Checkbox } from '@renderer/components/ui/checkbox'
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
import { Label } from '@renderer/components/ui/label'
import { Input } from '@renderer/components/ui/input'
import { Switch } from '@renderer/components/ui/switch'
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
import type { ContextCaptureLimits } from '@shared/contracts/settings'

type PendingModelCacheChange = {
  directory: string
  setting: string | null
}

function resolveDefaultModelCacheDraft(
  appDataDraft: string,
  appDataDirectory: string,
  defaultModelCacheDirectory: string,
): string {
  const baseDirectory = appDataDraft.trim()
  if (!baseDirectory) {
    return ''
  }
  if (!appDataDirectory || !defaultModelCacheDirectory.startsWith(appDataDirectory)) {
    return defaultModelCacheDirectory
  }

  let suffix = defaultModelCacheDirectory.slice(appDataDirectory.length)
  if (!suffix.startsWith('/') && !suffix.startsWith('\\')) {
    suffix = `${defaultModelCacheDirectory.includes('\\') ? '\\' : '/'}${suffix}`
  }
  if (
    (baseDirectory.endsWith('/') || baseDirectory.endsWith('\\')) &&
    (suffix.startsWith('/') || suffix.startsWith('\\'))
  ) {
    return `${baseDirectory}${suffix.slice(1)}`
  }
  return `${baseDirectory}${suffix}`
}

type ContextCaptureNumberField = {
  [K in keyof ContextCaptureLimits]: ContextCaptureLimits[K] extends number ? K : never
}[keyof ContextCaptureLimits]

const contextCaptureFields = [
  ['selectedTextLimit', 1, 262144],
  ['inputTextLimit', 1, 262144],
  ['surroundingTextLimit', 0, 65536],
  ['documentTextLimit', 0, 262144],
  ['accessibilityTreeNodeLimit', 0, 4096],
  ['accessibilityTreeDepthLimit', 0, 64],
  ['accessibilityTreeTextLimit', 0, 262144],
  ['browserPageSizeLimitMiB', 1, 512],
  ['browserPageNodeLimit', 1000, 1_000_000],
] as const satisfies ReadonlyArray<readonly [ContextCaptureNumberField, number, number]>

function contextCaptureDrafts(
  limits: ContextCaptureLimits,
): Record<ContextCaptureNumberField, string> {
  return Object.fromEntries(
    contextCaptureFields.map(([field]) => [field, String(limits[field])]),
  ) as Record<ContextCaptureNumberField, string>
}

export function SettingsPage(): React.JSX.Element {
  const { t } = useTranslation()
  const [appDataDraft, setAppDataDraft] = useState('')
  const [pendingAppData, setPendingAppData] = useState<string | null>(null)
  const [isCheckingAppData, setIsCheckingAppData] = useState(false)
  const [isMigratingAppData, setIsMigratingAppData] = useState(false)
  const [modelCacheDraft, setModelCacheDraft] = useState('')
  const [pendingModelCache, setPendingModelCache] = useState<PendingModelCacheChange | null>(null)
  const [isCheckingModelCache, setIsCheckingModelCache] = useState(false)
  const [isSavingModelCache, setIsSavingModelCache] = useState(false)
  const [moveExistingModelCache, setMoveExistingModelCache] = useState(false)
  const [autocompleteDelayDraft, setAutocompleteDelayDraft] = useState('500')
  const [defaultBrowserExtensionPort, setDefaultBrowserExtensionPort] = useState<number | null>(
    null,
  )
  const [browserExtensionPortDraft, setBrowserExtensionPortDraft] = useState('')
  const [isSavingBrowserExtensionPort, setIsSavingBrowserExtensionPort] = useState(false)
  const [contextCaptureDraft, setContextCaptureDraft] = useState<
    Record<ContextCaptureNumberField, string>
  >({
    selectedTextLimit: '32768',
    inputTextLimit: '32768',
    surroundingTextLimit: '8192',
    documentTextLimit: '32768',
    accessibilityTreeNodeLimit: '512',
    accessibilityTreeDepthLimit: '16',
    accessibilityTreeTextLimit: '65536',
    browserPageSizeLimitMiB: '64',
    browserPageNodeLimit: '100000',
  })
  const canDismissAppDataDialog = useRef(false)
  const canDismissModelCacheDialog = useRef(false)
  const committedSettings = useSettingsStore((state) => state.committedSettings)
  const languageOperation = useSettingsStore((state) => state.operations.language)
  const autocompleteDelayOperation = useSettingsStore(
    (state) => state.operations['assistant.autocomplete.delayMs'],
  )
  const contextCaptureOperation = useSettingsStore(
    (state) => state.operations['assistant.contextCapture'],
  )
  const saveLanguage = useSettingsStore((state) => state.saveLanguage)
  const saveAutocompleteDelay = useSettingsStore((state) => state.saveAutocompleteDelay)
  const saveContextCaptureLimits = useSettingsStore((state) => state.saveContextCaptureLimits)
  const saveModelCacheDirectory = useSettingsStore((state) => state.saveModelCacheDirectory)
  const appDataDirectory = useModelsStore((state) => state.runtimeSnapshot.appDataDirectory)
  const runtimeModelCacheDirectory = useModelsStore(
    (state) => state.runtimeSnapshot.modelCacheDirectory,
  )
  const defaultModelCacheDirectory = useModelsStore(
    (state) => state.runtimeSnapshot.defaultModelCacheDirectory,
  )
  const configuredModelCacheDirectory = committedSettings?.models.cacheDirectory ?? null
  const defaultModelCacheDraft =
    appDataDraft === appDataDirectory
      ? runtimeModelCacheDirectory
      : resolveDefaultModelCacheDraft(appDataDraft, appDataDirectory, defaultModelCacheDirectory)
  const displayedModelCacheDirectory = configuredModelCacheDirectory ?? defaultModelCacheDraft

  useEffect(() => {
    setAppDataDraft(appDataDirectory)
  }, [appDataDirectory])

  useEffect(() => {
    setModelCacheDraft(displayedModelCacheDirectory)
  }, [displayedModelCacheDirectory])

  useEffect(() => {
    if (committedSettings) {
      setAutocompleteDelayDraft(String(committedSettings.assistant.autocomplete.delayMs))
      setContextCaptureDraft(contextCaptureDrafts(committedSettings.assistant.contextCapture))
      if (defaultBrowserExtensionPort !== null) {
        setBrowserExtensionPortDraft(
          String(committedSettings.browserExtension.port ?? defaultBrowserExtensionPort),
        )
      }
    }
  }, [committedSettings, defaultBrowserExtensionPort])

  useEffect(() => {
    void renderer.browserExtension
      .getDefaultPort()
      .then(setDefaultBrowserExtensionPort)
      .catch((error: unknown) => {
        toast.error(formatError(error, 'Could not read the browser extension default port.'))
      })
  }, [])

  const handleLanguageChange = (value: string | null): void => {
    if (value !== 'en' && value !== 'ja') {
      return
    }

    void saveLanguage(value).catch(() => undefined)
  }

  const commitAutocompleteDelay = async (): Promise<void> => {
    if (!committedSettings) {
      return
    }
    const current = committedSettings.assistant.autocomplete.delayMs
    const parsed = Number(autocompleteDelayDraft.trim())
    if (!Number.isInteger(parsed) || parsed <= 0) {
      setAutocompleteDelayDraft(String(current))
      return
    }
    if (parsed === current) {
      return
    }
    try {
      await saveAutocompleteDelay(parsed)
    } catch {
      setAutocompleteDelayDraft(String(current))
    }
  }

  const commitContextCaptureLimits = async (): Promise<void> => {
    if (!committedSettings) {
      return
    }
    const current = committedSettings.assistant.contextCapture
    const next = { ...current }
    for (const [field, minimum, maximum] of contextCaptureFields) {
      const parsed = Number(contextCaptureDraft[field].trim())
      if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
        setContextCaptureDraft(contextCaptureDrafts(current))
        return
      }
      next[field] = parsed
    }
    if (contextCaptureFields.every(([field]) => next[field] === current[field])) {
      return
    }
    try {
      await saveContextCaptureLimits(next)
    } catch {
      setContextCaptureDraft(contextCaptureDrafts(current))
    }
  }

  const saveBrowserExtensionPort = async (port: number | null): Promise<void> => {
    if (
      !committedSettings ||
      defaultBrowserExtensionPort === null ||
      isSavingBrowserExtensionPort
    ) {
      return
    }
    setIsSavingBrowserExtensionPort(true)
    try {
      const settings = await renderer.browserExtension.setPort(port)
      setBrowserExtensionPortDraft(
        String(settings.browserExtension.port ?? defaultBrowserExtensionPort),
      )
    } catch (error) {
      setBrowserExtensionPortDraft(
        String(committedSettings.browserExtension.port ?? defaultBrowserExtensionPort),
      )
      toast.error(formatError(error, 'Could not change the browser extension connection port.'))
    } finally {
      setIsSavingBrowserExtensionPort(false)
    }
  }

  const commitBrowserExtensionPort = async (): Promise<void> => {
    if (!committedSettings || defaultBrowserExtensionPort === null) {
      return
    }
    const port = Number(browserExtensionPortDraft.trim())
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      setBrowserExtensionPortDraft(
        String(committedSettings.browserExtension.port ?? defaultBrowserExtensionPort),
      )
      return
    }
    if (port === (committedSettings.browserExtension.port ?? defaultBrowserExtensionPort)) {
      return
    }
    await saveBrowserExtensionPort(port)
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

  const requestModelCacheChange = async (
    directory: string,
    setting: string | null = directory.trim(),
  ): Promise<void> => {
    const candidate = directory.trim()
    if (
      (setting === null && configuredModelCacheDirectory === null) ||
      (setting !== null && candidate === displayedModelCacheDirectory)
    ) {
      setModelCacheDraft(displayedModelCacheDirectory)
      return
    }

    setIsCheckingModelCache(true)
    try {
      if (setting !== null) {
        await renderer.app.validateModelCacheDirectory(candidate)
      }
      canDismissModelCacheDialog.current = false
      setMoveExistingModelCache(false)
      setPendingModelCache({
        directory: setting === null ? defaultModelCacheDirectory : candidate,
        setting: setting === null ? null : candidate,
      })
    } catch (error) {
      setModelCacheDraft(displayedModelCacheDirectory)
      toast.error(formatError(error, 'The model cache directory cannot be used.'))
    } finally {
      setIsCheckingModelCache(false)
    }
  }

  const handleSelectModelCache = async (): Promise<void> => {
    try {
      const directory = await renderer.app.selectModelCacheDirectory()
      if (directory) {
        setModelCacheDraft(directory)
        await requestModelCacheChange(directory)
      }
    } catch (error) {
      setModelCacheDraft(displayedModelCacheDirectory)
      toast.error(formatError(error, 'Failed to select the model cache directory.'))
    }
  }

  const handleCancelModelCacheChange = (): void => {
    canDismissModelCacheDialog.current = false
    setPendingModelCache(null)
    setMoveExistingModelCache(false)
    setModelCacheDraft(displayedModelCacheDirectory)
  }

  const handleConfirmModelCacheChange = async (): Promise<void> => {
    if (!pendingModelCache) {
      return
    }

    canDismissModelCacheDialog.current = false
    setIsSavingModelCache(true)
    try {
      await saveModelCacheDirectory(pendingModelCache.setting, moveExistingModelCache)
      await renderer.app.restart()
    } catch {
      setPendingModelCache(null)
      setMoveExistingModelCache(false)
      setModelCacheDraft(displayedModelCacheDirectory)
    } finally {
      setIsSavingModelCache(false)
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
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600/10 text-emerald-600">
                  <RadioTower aria-hidden="true" className="size-[18px]" />
                </div>
                <div className="space-y-1">
                  <CardTitle className="font-semibold">
                    {t('settings.browserExtension.title')}
                  </CardTitle>
                  <CardDescription>{t('settings.browserExtension.description')}</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="max-w-md space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="browser-extension-port">
                    {t('settings.browserExtension.port')}
                  </Label>
                  {committedSettings.browserExtension.port != null ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isSavingBrowserExtensionPort}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => void saveBrowserExtensionPort(null)}
                    >
                      <RotateCcw aria-hidden="true" />
                      {t('settings.browserExtension.useDefault')}
                    </Button>
                  ) : null}
                </div>
                <Input
                  id="browser-extension-port"
                  type="number"
                  min={1024}
                  max={65535}
                  step={1}
                  value={browserExtensionPortDraft}
                  disabled={defaultBrowserExtensionPort === null || isSavingBrowserExtensionPort}
                  onChange={(event) => setBrowserExtensionPortDraft(event.currentTarget.value)}
                  onBlur={() => void commitBrowserExtensionPort()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.currentTarget.blur()
                    }
                  }}
                />
                <p className="text-xs leading-5 text-muted-foreground">
                  {t('settings.browserExtension.portDescription', {
                    port: defaultBrowserExtensionPort ?? '—',
                  })}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-start gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-sky-600/10 text-sky-600">
                  <ScanText aria-hidden="true" className="size-[18px]" />
                </div>
                <div className="space-y-1">
                  <CardTitle className="font-semibold">
                    {t('settings.contextCapture.title')}
                  </CardTitle>
                  <CardDescription>{t('settings.contextCapture.description')}</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="mb-5 flex items-center justify-between gap-4 rounded-lg border p-3">
                <div className="space-y-1">
                  <Label htmlFor="context-capture-unlimited">
                    {t('settings.contextCapture.unlimited.label')}
                  </Label>
                  <p className="text-xs leading-5 text-muted-foreground">
                    {t('settings.contextCapture.unlimited.description')}
                  </p>
                </div>
                <Switch
                  id="context-capture-unlimited"
                  checked={committedSettings.assistant.contextCapture.unlimited}
                  disabled={contextCaptureOperation.status === 'saving'}
                  onCheckedChange={(checked) =>
                    void saveContextCaptureLimits({
                      ...committedSettings.assistant.contextCapture,
                      unlimited: checked,
                    }).catch(() => undefined)
                  }
                />
              </div>
              <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
                {contextCaptureFields.map(([field, minimum, maximum]) => (
                  <div key={field} className="space-y-2">
                    <Label htmlFor={`context-capture-${field}`}>
                      {t(`settings.contextCapture.fields.${field}`)}
                    </Label>
                    <Input
                      id={`context-capture-${field}`}
                      type="number"
                      min={minimum}
                      max={maximum}
                      step={1}
                      value={contextCaptureDraft[field]}
                      disabled={
                        contextCaptureOperation.status === 'saving' ||
                        committedSettings.assistant.contextCapture.unlimited
                      }
                      onChange={(event) =>
                        setContextCaptureDraft((current) => ({
                          ...current,
                          [field]: event.currentTarget.value,
                        }))
                      }
                      onBlur={() => void commitContextCaptureLimits()}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.currentTarget.blur()
                        }
                      }}
                    />
                    <p className="text-xs leading-5 text-muted-foreground">
                      {t(`settings.contextCapture.descriptions.${field}`)}
                    </p>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-xs leading-5 text-muted-foreground">
                {t('settings.contextCapture.resourceNotice')}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-start gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-violet-600/10 text-violet-600">
                  <Timer aria-hidden="true" className="size-[18px]" />
                </div>
                <div className="space-y-1">
                  <CardTitle className="font-semibold">
                    {t('settings.autocomplete.title')}
                  </CardTitle>
                  <CardDescription>{t('settings.autocomplete.description')}</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="max-w-md space-y-2">
                <Label htmlFor="autocomplete-delay">{t('settings.autocomplete.delayLabel')}</Label>
                <Input
                  id="autocomplete-delay"
                  type="number"
                  min={1}
                  step={1}
                  value={autocompleteDelayDraft}
                  disabled={autocompleteDelayOperation.status === 'saving'}
                  onChange={(event) => setAutocompleteDelayDraft(event.currentTarget.value)}
                  onBlur={() => void commitAutocompleteDelay()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.currentTarget.blur()
                    }
                  }}
                />
                <p className="text-xs leading-5 text-muted-foreground">
                  {t('settings.autocomplete.delayDescription')}
                </p>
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
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="app-data-directory">{t('settings.appData.label')}</Label>
                <InputGroup>
                  <InputGroupInput
                    id="app-data-directory"
                    value={appDataDraft}
                    disabled={
                      isCheckingAppData ||
                      isMigratingAppData ||
                      isCheckingModelCache ||
                      isSavingModelCache
                    }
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
                      disabled={
                        isCheckingAppData ||
                        isMigratingAppData ||
                        isCheckingModelCache ||
                        isSavingModelCache
                      }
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
              </div>

              <div className="space-y-2 border-t pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="model-cache-directory">
                    {t('settings.appData.modelCache.label')}
                  </Label>
                  {configuredModelCacheDirectory !== null ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={
                        isCheckingAppData ||
                        isMigratingAppData ||
                        isCheckingModelCache ||
                        isSavingModelCache
                      }
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setModelCacheDraft(defaultModelCacheDirectory)
                        void requestModelCacheChange(defaultModelCacheDirectory, null)
                      }}
                    >
                      <RotateCcw aria-hidden="true" />
                      {t('settings.appData.modelCache.useDefault')}
                    </Button>
                  ) : null}
                </div>
                <InputGroup>
                  <InputGroupInput
                    id="model-cache-directory"
                    value={modelCacheDraft}
                    disabled={
                      isCheckingAppData ||
                      isMigratingAppData ||
                      isCheckingModelCache ||
                      isSavingModelCache
                    }
                    className="font-mono text-xs"
                    onChange={(event) => setModelCacheDraft(event.target.value)}
                    onBlur={() => {
                      if (!pendingModelCache && !isCheckingModelCache && !isSavingModelCache) {
                        void requestModelCacheChange(modelCacheDraft)
                      }
                    }}
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      size="icon-xs"
                      disabled={
                        isCheckingAppData ||
                        isMigratingAppData ||
                        isCheckingModelCache ||
                        isSavingModelCache
                      }
                      aria-label={t('settings.appData.modelCache.browse')}
                      title={t('settings.appData.modelCache.browse')}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => void handleSelectModelCache()}
                    >
                      {isCheckingModelCache ? (
                        <LoaderCircle aria-hidden="true" className="animate-spin" />
                      ) : (
                        <FolderOpen aria-hidden="true" />
                      )}
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
                <p className="text-xs leading-5 text-muted-foreground">
                  {t('settings.appData.modelCache.description')}
                </p>
              </div>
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

      <Dialog
        open={pendingModelCache !== null}
        onOpenChange={(open) => {
          if (!open && canDismissModelCacheDialog.current && !isSavingModelCache) {
            handleCancelModelCacheChange()
          }
        }}
        onOpenChangeComplete={(open) => {
          canDismissModelCacheDialog.current = open
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{t('settings.appData.modelCache.restart.title')}</DialogTitle>
            <DialogDescription>
              {t('settings.appData.modelCache.restart.description')}
            </DialogDescription>
          </DialogHeader>
          <p className="break-all rounded-md border bg-muted/45 px-3 py-2 font-mono text-xs text-foreground">
            {pendingModelCache?.directory}
          </p>
          <div className="flex items-center gap-2.5">
            <Checkbox
              id="move-existing-model-cache"
              checked={moveExistingModelCache}
              disabled={isSavingModelCache}
              onCheckedChange={setMoveExistingModelCache}
              aria-label={t('settings.appData.modelCache.restart.moveExistingDescription')}
            />
            <Label
              htmlFor="move-existing-model-cache"
              className="cursor-pointer text-sm font-normal text-muted-foreground"
            >
              {t('settings.appData.modelCache.restart.moveExistingDescription')}
            </Label>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isSavingModelCache}
              onClick={handleCancelModelCacheChange}
            >
              {t('settings.appData.modelCache.restart.cancel')}
            </Button>
            <Button
              type="button"
              disabled={isSavingModelCache}
              onClick={() => void handleConfirmModelCacheChange()}
            >
              {isSavingModelCache ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : null}
              {t(
                isSavingModelCache
                  ? 'settings.appData.modelCache.restart.restarting'
                  : 'settings.appData.modelCache.restart.confirm',
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
