import type { LucideIcon } from 'lucide-react'
import {
  BookOpenText,
  Cable,
  CircleAlert,
  Clipboard,
  Cpu,
  Database,
  Download,
  FileInput,
  Gauge,
  LoaderCircle,
  RefreshCw,
  Server,
  Sparkles,
  Trash2,
  Type,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@renderer/components/ui/combobox'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@renderer/components/ui/card'
import { Input } from '@renderer/components/ui/input'
import { Label } from '@renderer/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@renderer/components/ui/select'
import { Separator } from '@renderer/components/ui/separator'
import { Switch } from '@renderer/components/ui/switch'
import { cn } from '@renderer/lib/utils'
import { formatVariantLabel } from '@renderer/lib/model-variant'
import { useModelSelectionDraftStore } from '@renderer/stores/model-selection-draft-store'
import { useModelsStore } from '@renderer/stores/models-store'
import {
  useSettingsStore,
  type SettingOperationKey,
  type SettingOperationState,
} from '@renderer/stores/settings-store'
import type { ModelCatalogItem, ModelCatalogVariant } from '@shared/contracts/models'
import type { NativeHelperState } from '@shared/contracts/native-helper'
import {
  defaultInferenceParameters,
  type AssistantFeature,
  type InferenceParameters,
} from '@shared/contracts/settings'
import { resolveThinkingValue } from '@shared/model-thinking'

import { ModelManagerDialog } from '../components/model-manager-dialog'

type Feature = {
  id: AssistantFeature
  nameKey: string
  descriptionKey: string
  icon: LucideIcon
  iconClassName: string
}

type FeatureToggleProps = {
  feature: Feature
  enabled: boolean
  operation: SettingOperationState
  onEnabledChange: (enabled: boolean) => void
}

type InferenceNumberSettingProps = {
  id: string
  label: string
  value: number
  min?: number
  max?: number
  step: number
  integer?: boolean
  onCommit: (value: number) => Promise<void>
}

const features: Feature[] = [
  {
    id: 'readingAssistance',
    nameKey: 'home.features.readingAssistance.name',
    descriptionKey: 'home.features.readingAssistance.description',
    icon: BookOpenText,
    iconClassName: 'bg-primary/10 text-primary',
  },
  {
    id: 'writingAssistance',
    nameKey: 'home.features.writingAssistance.name',
    descriptionKey: 'home.features.writingAssistance.description',
    icon: Sparkles,
    iconClassName: 'bg-green-600/10 text-green-600',
  },
  {
    id: 'autocomplete',
    nameKey: 'home.features.autocomplete.name',
    descriptionKey: 'home.features.autocomplete.description',
    icon: Type,
    iconClassName: 'bg-violet-600/10 text-violet-600',
  },
  {
    id: 'clipboard',
    nameKey: 'home.features.clipboard.name',
    descriptionKey: 'home.features.clipboard.description',
    icon: Clipboard,
    iconClassName: 'bg-amber-600/10 text-amber-600',
  },
  {
    id: 'formFilling',
    nameKey: 'home.features.formFilling.name',
    descriptionKey: 'home.features.formFilling.description',
    icon: FileInput,
    iconClassName: 'bg-secondary text-secondary-foreground',
  },
]

function featureOperationKey(feature: AssistantFeature): SettingOperationKey {
  return `assistant.features.${feature}`
}

function findPreferredVariant(
  model: ModelCatalogItem,
  preferredVariantId: string | null,
  loadedVariantId: string | null,
): ModelCatalogVariant | null {
  return (
    model.variants.find((variant) => variant.variantId === preferredVariantId) ??
    model.variants.find((variant) => variant.variantId === loadedVariantId) ??
    model.variants.find((variant) => variant.cached) ??
    model.variants[0] ??
    null
  )
}

function formatVariantMetadata(variant: ModelCatalogVariant): string {
  return [
    formatVariantLabel(variant),
    variant.fileSizeMb === null ? null : `${Math.round(variant.fileSizeMb)} MB`,
  ]
    .filter((value): value is string => Boolean(value))
    .join(' · ')
}

function FeatureToggle({
  feature,
  enabled,
  operation,
  onEnabledChange,
}: FeatureToggleProps): React.JSX.Element {
  const { t } = useTranslation()
  const Icon = feature.icon
  const name = t(feature.nameKey)
  const switchId = `feature-${feature.id}`
  const isSaving = operation.status === 'saving'

  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl px-1 py-2.5">
      <div
        className={cn(
          'flex size-11 shrink-0 items-center justify-center rounded-xl',
          feature.iconClassName,
        )}
      >
        <Icon aria-hidden="true" className="size-[18px]" />
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <h3 className="text-sm font-semibold text-foreground">{name}</h3>
        <p className="text-xs leading-5 text-muted-foreground">{t(feature.descriptionKey)}</p>
      </div>
      <Switch
        id={switchId}
        className="shrink-0"
        checked={enabled}
        disabled={isSaving}
        onCheckedChange={onEnabledChange}
        aria-label={name}
      />
    </div>
  )
}

function InferenceNumberSetting({
  id,
  label,
  value,
  min,
  max,
  step,
  integer = false,
  onCommit,
}: InferenceNumberSettingProps): React.JSX.Element {
  const [draft, setDraft] = useState(() => String(value))
  const commitVersion = useRef(0)

  useEffect(() => {
    setDraft(String(value))
  }, [value])

  const commit = async (): Promise<void> => {
    const trimmedDraft = draft.trim()
    if (!trimmedDraft) {
      setDraft(String(value))
      return
    }

    const parsedValue = Number(trimmedDraft)
    if (!Number.isFinite(parsedValue)) {
      setDraft(String(value))
      return
    }

    let normalizedValue = parsedValue
    if (min !== undefined) {
      normalizedValue = Math.max(min, normalizedValue)
    }
    if (max !== undefined) {
      normalizedValue = Math.min(max, normalizedValue)
    }
    if (integer) {
      normalizedValue = Math.round(normalizedValue)
    }

    setDraft(String(normalizedValue))
    if (normalizedValue === value) {
      return
    }

    const version = ++commitVersion.current
    try {
      await onCommit(normalizedValue)
    } catch {
      if (commitVersion.current === version) {
        setDraft(String(value))
      }
    }
  }

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <Input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        value={draft}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={() => void commit()}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.currentTarget.blur()
          }
        }}
      />
    </div>
  )
}

export function HomePage(): React.JSX.Element {
  const { t } = useTranslation()
  const [modelManagerOpen, setModelManagerOpen] = useState(false)
  const [systemIntegration, setSystemIntegration] = useState<NativeHelperState>({
    status: 'starting',
    errorCode: null,
  })
  const committedSettings = useSettingsStore((state) => state.committedSettings)
  const operations = useSettingsStore((state) => state.operations)
  const saveAssistantEnabled = useSettingsStore((state) => state.saveAssistantEnabled)
  const saveFeatureEnabled = useSettingsStore((state) => state.saveFeatureEnabled)
  const saveVariantInferenceParameters = useSettingsStore(
    (state) => state.saveVariantInferenceParameters,
  )
  const clearSettingOperationError = useSettingsStore((state) => state.clearOperationError)

  const catalogSnapshot = useModelsStore((state) => state.catalogSnapshot)
  const runtimeSnapshot = useModelsStore((state) => state.runtimeSnapshot)
  const downloadSnapshot = useModelsStore((state) => state.downloadSnapshot)
  const modelCommand = useModelsStore((state) => state.command)
  const refreshCatalog = useModelsStore((state) => state.refreshCatalog)
  const applyModel = useModelsStore((state) => state.applyModel)
  const unloadCurrentModel = useModelsStore((state) => state.unloadCurrentModel)
  const removeCachedModel = useModelsStore((state) => state.removeCachedModel)
  const cancelCurrentDownload = useModelsStore((state) => state.cancelCurrentDownload)
  const clearCommandError = useModelsStore((state) => state.clearCommandError)
  const clearModelErrors = useModelsStore((state) => state.clearErrors)

  const draftTarget = useModelSelectionDraftStore((state) => state.target)
  const draftInitialized = useModelSelectionDraftStore((state) => state.initialized)
  const initializeDraftTarget = useModelSelectionDraftStore((state) => state.initializeTarget)
  const replaceDraftTarget = useModelSelectionDraftStore((state) => state.replaceTarget)

  useEffect(() => {
    let active = true
    const unsubscribe = renderer.nativeHelper.onStateChanged((state) => {
      setSystemIntegration(state)
    })
    void renderer.nativeHelper.getState().then((state) => {
      if (active) {
        setSystemIntegration(state)
      }
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!committedSettings) {
      return
    }

    if (!draftInitialized) {
      initializeDraftTarget(
        committedSettings.models.hasAppliedSelection && committedSettings.models.selectedModelId
          ? {
              modelId: committedSettings.models.selectedModelId,
              variantId: committedSettings.models.selectedVariantId,
            }
          : null,
      )
      return
    }

    if (!draftTarget || catalogSnapshot.status !== 'ready') {
      return
    }

    const model = catalogSnapshot.models.find(
      (candidate) => candidate.modelId === draftTarget.modelId,
    )
    if (!model) {
      return
    }

    if (!model.variants.some((variant) => variant.variantId === draftTarget.variantId)) {
      const variant = findPreferredVariant(model, null, null)
      replaceDraftTarget(variant ? { modelId: model.modelId, variantId: variant.variantId } : null)
    }
  }, [
    catalogSnapshot.models,
    catalogSnapshot.status,
    committedSettings,
    draftInitialized,
    draftTarget,
    initializeDraftTarget,
    replaceDraftTarget,
    runtimeSnapshot.loadedModelId,
    runtimeSnapshot.loadedVariantId,
  ])

  if (!committedSettings) {
    return (
      <section className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Application settings are unavailable.
      </section>
    )
  }

  const assistantEnabled = committedSettings.assistant.enabled
  const selectionTarget = draftInitialized
    ? draftTarget
    : committedSettings.models.hasAppliedSelection && committedSettings.models.selectedModelId
      ? {
          modelId: committedSettings.models.selectedModelId,
          variantId: committedSettings.models.selectedVariantId,
        }
      : null
  const assistantOperation = operations['assistant.enabled']
  const modelSelectionOperation = operations['models.selection']
  const selectedModel = selectionTarget
    ? (catalogSnapshot.models.find((model) => model.modelId === selectionTarget.modelId) ?? null)
    : null
  const selectedVariant = selectedModel
    ? (selectedModel.variants.find((variant) => variant.variantId === selectionTarget?.variantId) ??
      null)
    : null
  const modelOptions =
    selectionTarget?.modelId && !selectedModel
      ? [
          ...catalogSnapshot.models,
          {
            modelId: selectionTarget.modelId,
            alias: selectionTarget.modelId,
            displayName: selectionTarget.modelId,
            publisher: null,
            task: null,
            variants: [],
          } satisfies ModelCatalogItem,
        ]
      : catalogSnapshot.models
  const selectedModelOption = selectionTarget
    ? (modelOptions.find((model) => model.modelId === selectionTarget.modelId) ?? null)
    : null
  const inferenceTarget =
    selectedModel && selectedVariant
      ? { modelId: selectedModel.modelId, variantId: selectedVariant.variantId }
      : null
  const inferenceParameters = inferenceTarget
    ? (committedSettings.models.inferenceParameters[inferenceTarget.modelId]?.[
        inferenceTarget.variantId
      ] ?? defaultInferenceParameters)
    : null
  const maxInferenceTokens = Math.min(4096, selectedVariant?.maxOutputTokens ?? 4096)
  const maxInferenceInputTokens = Math.min(262144, selectedVariant?.contextLength ?? 262144)
  const thinkingCapability = selectedVariant?.thinkingCapability ?? null
  const thinkingValue =
    thinkingCapability && inferenceParameters
      ? resolveThinkingValue(thinkingCapability, inferenceParameters.thinking)
      : null
  const loadedModel = runtimeSnapshot.loadedModelId
    ? (catalogSnapshot.models.find((model) => model.modelId === runtimeSnapshot.loadedModelId) ??
      null)
    : null
  const loadedVariant = loadedModel
    ? (loadedModel.variants.find(
        (variant) => variant.variantId === runtimeSnapshot.loadedVariantId,
      ) ?? null)
    : null

  const activeDownload =
    downloadSnapshot.status === 'preparing' || downloadSnapshot.status === 'downloading'
  const downloadingModel = activeDownload
    ? (catalogSnapshot.models.find((model) => model.modelId === downloadSnapshot.target?.modelId) ??
      null)
    : null
  const downloadingVariant = downloadingModel
    ? (downloadingModel.variants.find(
        (variant) => variant.variantId === downloadSnapshot.target?.variantId,
      ) ?? null)
    : null
  const isExecutionProviderBusy =
    runtimeSnapshot.executionProviderStatus === 'preparing' ||
    runtimeSnapshot.executionProviderStatus === 'downloading'
  const isCatalogRefreshing = catalogSnapshot.status === 'refreshing'
  const isRuntimeBusy = runtimeSnapshot.operation !== 'none'
  const isSavingSelection = modelSelectionOperation.status === 'saving'
  const isCommandRunning = modelCommand.status === 'running'
  const controlsDisabled =
    isExecutionProviderBusy ||
    isCatalogRefreshing ||
    isRuntimeBusy ||
    isSavingSelection ||
    isCommandRunning
  const isSelectedLoaded = Boolean(
    selectedModel &&
    selectedVariant &&
    runtimeSnapshot.loadedModelId === selectedModel.modelId &&
    runtimeSnapshot.loadedVariantId === selectedVariant.variantId,
  )
  const isSelectedApplied = Boolean(
    selectedModel &&
    selectedVariant &&
    committedSettings.models.hasAppliedSelection &&
    committedSettings.models.selectedModelId === selectedModel.modelId &&
    committedSettings.models.selectedVariantId === selectedVariant.variantId,
  )
  const operationError =
    modelCommand.error ??
    downloadSnapshot.error ??
    modelSelectionOperation.error ??
    runtimeSnapshot.executionProviderError ??
    runtimeSnapshot.error ??
    catalogSnapshot.error

  const executionProviderDescription = (() => {
    if (runtimeSnapshot.executionProviderStatus !== 'downloading') {
      return t('home.model.status.preparingExecutionProviders')
    }

    const provider = runtimeSnapshot.executionProviderName
    const current = runtimeSnapshot.executionProviderIndex
    const total = runtimeSnapshot.executionProviderTotal
    const progress = runtimeSnapshot.executionProviderProgress
    if (!provider || current === null || total === null || progress === null) {
      return t('home.model.status.preparingExecutionProviders')
    }

    return t('home.model.status.executionProviderProgress', {
      provider,
      current,
      total,
      progress: Math.round(progress),
    })
  })()

  const catalogStatusValue = (() => {
    switch (catalogSnapshot.status) {
      case 'refreshing':
        return catalogSnapshot.refreshedAt === null
          ? t('home.runtime.notInitialized')
          : t('home.runtime.ready')
      case 'ready':
        return t('home.runtime.ready')
      case 'error':
        return t('home.runtime.error')
      default:
        return t('home.runtime.notInitialized')
    }
  })()

  const modelStatusValue = (() => {
    switch (runtimeSnapshot.operation) {
      case 'preparing':
        return t('home.runtime.preparing')
      case 'downloading':
        return downloadSnapshot.progress === null
          ? t('home.runtime.downloading')
          : `${t('home.runtime.downloading')} · ${Math.round(downloadSnapshot.progress)}%`
      case 'loading':
        return t('home.runtime.loading')
      case 'unloading':
        return t('home.runtime.unloading')
      case 'removing':
        return t('home.runtime.removing')
      default:
        if (runtimeSnapshot.loadedModelId) {
          return t('home.runtime.loaded')
        }
        return runtimeSnapshot.status === 'error'
          ? t('home.runtime.error')
          : t('home.runtime.notLoaded')
    }
  })()

  const systemIntegrationValue = (() => {
    switch (systemIntegration.status) {
      case 'starting':
        return t('home.runtime.initializing')
      case 'restarting':
        return t('home.runtime.restarting')
      case 'ready':
        return t('home.runtime.ready')
      case 'disabled':
        return t('home.runtime.unavailable')
      case 'failed':
        return t('home.runtime.error')
    }
  })()

  const runtimeStatus = [
    {
      label: t('home.runtime.systemIntegration'),
      value: systemIntegrationValue,
      icon: Cable,
    },
    { label: t('home.runtime.foundryLocal'), value: catalogStatusValue, icon: Server },
    { label: t('home.runtime.modelStatus'), value: modelStatusValue, icon: Gauge },
    {
      label: t('home.runtime.currentModel'),
      value:
        loadedModel?.displayName ??
        runtimeSnapshot.loadedModelId ??
        downloadingModel?.displayName ??
        (activeDownload ? downloadSnapshot.target?.modelId : null) ??
        t('home.runtime.notAvailable'),
      icon: Cpu,
    },
    {
      label: t('home.runtime.variant'),
      value:
        (loadedVariant ? formatVariantLabel(loadedVariant) : null) ??
        runtimeSnapshot.loadedVariantId ??
        (downloadingVariant ? formatVariantLabel(downloadingVariant) : null) ??
        (activeDownload ? downloadSnapshot.target?.variantId : null) ??
        t('home.runtime.notAvailable'),
      icon: Sparkles,
    },
  ] as const

  const modelReadinessTitle = (() => {
    if (operationError) {
      return t('home.model.status.operationFailed')
    }
    if (isExecutionProviderBusy) {
      return t('home.model.status.downloadingExecutionProviders')
    }
    if (isCatalogRefreshing) {
      return t('home.model.status.refreshingCatalog')
    }
    if (runtimeSnapshot.operation !== 'none') {
      return modelStatusValue
    }
    if (isSavingSelection) {
      return t('home.model.status.savingSelection')
    }
    if (!selectedModel || !selectedVariant) {
      return t('home.model.status.selectModel')
    }
    if (isSelectedLoaded && isSelectedApplied) {
      return t('home.model.status.applied')
    }
    return selectedVariant.cached
      ? t('home.model.status.availableLocally')
      : t('home.model.status.downloadRequired')
  })()

  const applyButtonLabel = (() => {
    if (modelCommand.status === 'running' && modelCommand.action === 'apply') {
      return t('home.model.applying')
    }
    if (isSelectedLoaded && isSelectedApplied) {
      return t('home.model.applied')
    }
    return t('home.model.apply')
  })()

  const handleModelChange = (modelId: string | null): void => {
    clearModelErrors()
    clearSettingOperationError('models.selection')
    if (!modelId) {
      replaceDraftTarget(null)
      return
    }

    const model = catalogSnapshot.models.find((candidate) => candidate.modelId === modelId)
    if (!model) {
      replaceDraftTarget(null)
      return
    }

    const variant = findPreferredVariant(
      model,
      null,
      runtimeSnapshot.loadedModelId === model.modelId ? runtimeSnapshot.loadedVariantId : null,
    )
    replaceDraftTarget(variant ? { modelId: model.modelId, variantId: variant.variantId } : null)
  }

  const handleVariantChange = (variantId: string | null): void => {
    clearModelErrors()
    clearSettingOperationError('models.selection')
    if (!selectedModel || !variantId) {
      return
    }
    replaceDraftTarget({ modelId: selectedModel.modelId, variantId })
  }

  const saveInferenceParameter = <Key extends keyof InferenceParameters>(
    key: Key,
    value: InferenceParameters[Key],
  ): Promise<void> => {
    if (!inferenceTarget) {
      return Promise.resolve()
    }

    return saveVariantInferenceParameters(inferenceTarget.modelId, inferenceTarget.variantId, {
      [key]: value,
    }).then(() => undefined)
  }

  return (
    <>
      <section className="space-y-6 md:space-y-7">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground md:text-[28px]">
            {t('home.title')}
          </h1>
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
            {t('home.description')}
          </p>
        </div>

        <Card>
          <CardContent className="flex flex-wrap items-center gap-4 @lg/main:flex-nowrap @lg/main:px-7">
            <div className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Sparkles aria-hidden="true" className="size-6" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <h2 className="text-base font-semibold text-foreground">{t('home.assistant')}</h2>
              <p className="text-sm leading-6 text-muted-foreground">
                {t('home.assistantDescription')}
              </p>
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-3 pl-16 @lg/main:pl-0">
              <Switch
                id="assistant-enabled"
                checked={assistantEnabled}
                disabled={assistantOperation.status === 'saving'}
                onCheckedChange={(enabled: boolean) => {
                  void saveAssistantEnabled(enabled).catch(() => undefined)
                }}
                aria-label={t('home.enableAssistant')}
              />
              <span className="w-7 text-xs font-semibold text-primary">
                {t(assistantEnabled ? 'home.on' : 'home.off')}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-semibold">{t('home.featureToggles.title')}</CardTitle>
            <CardDescription className="text-xs">
              {t('home.featureToggles.description')}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-x-8 gap-y-1 @2xl/main:grid-cols-2">
            {features.map((feature) => {
              const operation = operations[featureOperationKey(feature.id)]
              return (
                <FeatureToggle
                  key={feature.id}
                  feature={feature}
                  enabled={committedSettings.assistant.features[feature.id]}
                  operation={operation}
                  onEnabledChange={(enabled) => {
                    void saveFeatureEnabled(feature.id, enabled).catch(() => undefined)
                  }}
                />
              )
            })}
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 gap-4 @4xl/main:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2.5">
                <div className="flex size-9 items-center justify-center rounded-xl bg-green-600/10 text-green-600">
                  <Gauge aria-hidden="true" className="size-[18px]" />
                </div>
                <div>
                  <CardTitle className="font-semibold">{t('home.runtime.title')}</CardTitle>
                  <CardDescription className="mt-0.5 text-xs">
                    {t('home.runtime.description')}
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-1">
              {runtimeStatus.map((status, index) => {
                const Icon = status.icon
                return (
                  <div key={status.label}>
                    {index > 0 && <Separator className="my-1 bg-border/65" />}
                    <div className="flex min-w-0 items-center gap-3 py-2.5">
                      <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 text-xs text-muted-foreground">
                        {status.label}
                      </span>
                      <span className="truncate text-right text-xs font-semibold text-foreground">
                        {status.value}
                      </span>
                    </div>
                  </div>
                )
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Cpu aria-hidden="true" className="size-[18px]" />
                </div>
                <div className="min-w-0 flex-1">
                  <CardTitle className="font-semibold">{t('home.model.title')}</CardTitle>
                  <CardDescription className="mt-0.5 text-xs">
                    {t('home.model.description')}
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={controlsDisabled}
                  onClick={() => {
                    clearCommandError()
                    void refreshCatalog().catch(() => undefined)
                  }}
                >
                  <RefreshCw
                    aria-hidden="true"
                    className={cn('size-3.5', isCatalogRefreshing && 'animate-spin')}
                  />
                  {t('home.model.refresh')}
                </Button>
              </div>
            </CardHeader>

            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 gap-4 @xl/main:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="model-select" className="text-xs">
                    {t('home.model.modelLabel')}
                  </Label>
                  <Combobox
                    items={modelOptions}
                    value={selectedModelOption}
                    disabled={controlsDisabled || modelOptions.length === 0}
                    itemToStringLabel={(model) => model.displayName}
                    itemToStringValue={(model) => model.modelId}
                    isItemEqualToValue={(model, value) => model.modelId === value.modelId}
                    filter={(model, query) => {
                      const normalizedQuery = query.trim().toLocaleLowerCase()
                      return [
                        model.modelId,
                        model.alias,
                        model.displayName,
                        model.publisher ?? '',
                        model.task ?? '',
                      ].some((value) => value.toLocaleLowerCase().includes(normalizedQuery))
                    }}
                    onValueChange={(model) => handleModelChange(model?.modelId ?? null)}
                  >
                    <ComboboxInput
                      id="model-select"
                      className="w-full"
                      placeholder={t('home.model.searchPlaceholder')}
                      aria-label={t('home.model.modelLabel')}
                      disabled={controlsDisabled || modelOptions.length === 0}
                    />
                    <ComboboxContent>
                      <ComboboxEmpty>{t('home.model.noSearchResults')}</ComboboxEmpty>
                      <ComboboxList>
                        {(model: ModelCatalogItem) => (
                          <ComboboxItem key={model.modelId} value={model}>
                            <span className="min-w-0">
                              <span className="block truncate">{model.displayName}</span>
                              {model.publisher && (
                                <span className="block truncate text-[11px] text-muted-foreground">
                                  {model.publisher}
                                </span>
                              )}
                            </span>
                          </ComboboxItem>
                        )}
                      </ComboboxList>
                    </ComboboxContent>
                  </Combobox>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="variant-select" className="text-xs">
                    {t('home.model.variantLabel')}
                  </Label>
                  <Select
                    value={selectionTarget?.variantId ?? null}
                    disabled={
                      controlsDisabled || !selectedModel || selectedModel.variants.length === 0
                    }
                    onValueChange={handleVariantChange}
                  >
                    <SelectTrigger id="variant-select" className="w-full">
                      {selectedVariant ? (
                        <span
                          data-slot="select-value"
                          className="min-w-0 flex-1 truncate text-left"
                          title={selectedVariant.displayName}
                        >
                          {formatVariantLabel(selectedVariant)}
                        </span>
                      ) : selectionTarget?.variantId ? (
                        <span
                          data-slot="select-value"
                          className="min-w-0 flex-1 truncate text-left"
                          title={selectionTarget.variantId}
                        >
                          {selectionTarget.variantId}
                        </span>
                      ) : (
                        <SelectValue placeholder={t('home.model.selectVariantPlaceholder')} />
                      )}
                    </SelectTrigger>
                    <SelectContent>
                      {selectedModel?.variants.map((variant) => (
                        <SelectItem key={variant.variantId} value={variant.variantId}>
                          <span className="flex min-w-0 flex-1 items-center gap-2">
                            <span className="truncate" title={variant.displayName}>
                              {formatVariantLabel(variant)}
                            </span>
                            {variant.cached && (
                              <span className="ml-auto text-[10px] font-medium text-green-700">
                                {t('home.model.cached')}
                              </span>
                            )}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div
                className={cn(
                  'rounded-lg border bg-muted/60 p-3.5',
                  operationError && 'border-destructive/35 bg-destructive/5',
                )}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={cn(
                      'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary',
                      operationError && 'bg-destructive/10 text-destructive',
                    )}
                  >
                    {operationError ? (
                      <CircleAlert aria-hidden="true" className="size-3.5" />
                    ) : controlsDisabled ? (
                      <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" />
                    ) : selectedVariant?.cached ? (
                      <Sparkles aria-hidden="true" className="size-3.5" />
                    ) : (
                      <Download aria-hidden="true" className="size-3.5" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        {modelReadinessTitle}
                      </span>
                      {selectedVariant && (
                        <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                          {selectedVariant.cached
                            ? t('home.model.cached')
                            : t('home.model.notCached')}
                        </Badge>
                      )}
                      {isSelectedLoaded && (
                        <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                          {t('home.model.loaded')}
                        </Badge>
                      )}
                    </div>
                    {operationError ? (
                      <p className="break-words text-[11px] leading-5 text-destructive">
                        {operationError}
                      </p>
                    ) : isExecutionProviderBusy ? (
                      <p className="text-[11px] leading-5 text-muted-foreground">
                        {executionProviderDescription}
                      </p>
                    ) : isCatalogRefreshing ? (
                      <p className="text-[11px] leading-5 text-muted-foreground">
                        {t('home.model.status.refreshingCatalog')}
                      </p>
                    ) : selectedVariant ? (
                      <p className="text-[11px] leading-5 text-muted-foreground">
                        {formatVariantMetadata(selectedVariant) ||
                          t('home.model.metadataUnavailable')}
                      </p>
                    ) : (
                      <p className="text-[11px] leading-5 text-muted-foreground">
                        {catalogSnapshot.models.length === 0
                          ? t('home.model.catalogEmpty')
                          : t('home.model.selectModelHelp')}
                      </p>
                    )}
                  </div>
                  {activeDownload && (
                    <Button
                      type="button"
                      variant="outline"
                      className="shrink-0 text-destructive hover:text-destructive"
                      onClick={() => {
                        clearCommandError()
                        void cancelCurrentDownload().catch(() => undefined)
                      }}
                    >
                      <X aria-hidden="true" className="size-4" />
                      {t('home.model.cancelDownload')}
                    </Button>
                  )}
                  {!activeDownload && draftTarget && selectedVariant?.cached && (
                    <Button
                      type="button"
                      variant="outline"
                      className="shrink-0 text-destructive hover:text-destructive"
                      disabled={controlsDisabled || isSelectedLoaded}
                      onClick={() => {
                        clearCommandError()
                        void removeCachedModel(draftTarget).catch(() => undefined)
                      }}
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                      {t('home.modelManager.delete')}
                    </Button>
                  )}
                </div>
              </div>

              {inferenceTarget && inferenceParameters && (
                <>
                  <Separator />

                  <div className="space-y-3">
                    <div className="space-y-0.5">
                      <h3 className="text-sm font-semibold text-foreground">
                        {t('home.model.inference.title')}
                      </h3>
                      <p className="text-xs leading-5 text-muted-foreground">
                        {t('home.model.inference.description')}
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-4 @xl/main:grid-cols-2">
                      {thinkingCapability && thinkingValue && (
                        <div className="col-span-full flex items-center justify-between gap-4 rounded-lg border bg-muted/60 p-3.5">
                          <div className="min-w-0 space-y-0.5">
                            <Label id="inference-thinking-label" className="text-xs">
                              {thinkingCapability.type === 'effort'
                                ? t('home.model.inference.reasoningLevel')
                                : t('home.model.inference.thinking')}
                            </Label>
                            <p className="text-xs leading-5 text-muted-foreground">
                              {thinkingCapability.type === 'toggle'
                                ? t('home.model.inference.thinkingToggleDescription')
                                : t('home.model.inference.thinkingEffortDescription')}
                            </p>
                          </div>
                          {thinkingCapability.type === 'toggle' ? (
                            <div
                              role="group"
                              aria-labelledby="inference-thinking-label"
                              className="inline-flex shrink-0 rounded-md border border-input p-0.5"
                            >
                              {(['off', 'on'] as const).map((value) => (
                                <Button
                                  key={value}
                                  type="button"
                                  size="sm"
                                  variant={thinkingValue === value ? 'default' : 'ghost'}
                                  className="h-7 min-w-14 px-3"
                                  aria-pressed={thinkingValue === value}
                                  onClick={() => {
                                    void saveInferenceParameter('thinking', value).catch(
                                      () => undefined,
                                    )
                                  }}
                                >
                                  {t(value === 'on' ? 'home.on' : 'home.off')}
                                </Button>
                              ))}
                            </div>
                          ) : (
                            <div
                              role="group"
                              aria-labelledby="inference-thinking-label"
                              className="inline-flex shrink-0 rounded-md border border-input p-0.5"
                            >
                              {thinkingCapability.values.map((value) => (
                                <Button
                                  key={value}
                                  type="button"
                                  size="sm"
                                  variant={thinkingValue === value ? 'default' : 'ghost'}
                                  className="h-7 min-w-20 px-3"
                                  aria-pressed={thinkingValue === value}
                                  onClick={() => {
                                    void saveInferenceParameter('thinking', value).catch(
                                      () => undefined,
                                    )
                                  }}
                                >
                                  {t(`home.model.inference.thinkingEffort.${value}`)}
                                </Button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                      <InferenceNumberSetting
                        key={`${draftTarget?.modelId}-${draftTarget?.variantId}-temperature`}
                        id="inference-temperature"
                        label={t('home.model.inference.temperature')}
                        value={inferenceParameters.temperature}
                        min={0}
                        max={2}
                        step={0.1}
                        onCommit={(value) => saveInferenceParameter('temperature', value)}
                      />
                      <InferenceNumberSetting
                        key={`${draftTarget?.modelId}-${draftTarget?.variantId}-top-p`}
                        id="inference-top-p"
                        label={t('home.model.inference.topP')}
                        value={inferenceParameters.topP}
                        min={0}
                        max={1}
                        step={0.05}
                        onCommit={(value) => saveInferenceParameter('topP', value)}
                      />
                      <InferenceNumberSetting
                        key={`${draftTarget?.modelId}-${draftTarget?.variantId}-max-input-tokens`}
                        id="inference-max-input-tokens"
                        label={t('home.model.inference.maxInputTokens')}
                        value={inferenceParameters.maxInputTokens}
                        min={1}
                        max={maxInferenceInputTokens}
                        step={1}
                        integer
                        onCommit={(value) => saveInferenceParameter('maxInputTokens', value)}
                      />
                      <InferenceNumberSetting
                        key={`${draftTarget?.modelId}-${draftTarget?.variantId}-max-tokens`}
                        id="inference-max-tokens"
                        label={t('home.model.inference.maxOutputTokens')}
                        value={inferenceParameters.maxTokens}
                        min={1}
                        max={maxInferenceTokens}
                        step={1}
                        integer
                        onCommit={(value) => saveInferenceParameter('maxTokens', value)}
                      />
                      <InferenceNumberSetting
                        key={`${draftTarget?.modelId}-${draftTarget?.variantId}-top-k`}
                        id="inference-top-k"
                        label={t('home.model.inference.topK')}
                        value={inferenceParameters.topK}
                        min={1}
                        step={1}
                        integer
                        onCommit={(value) => saveInferenceParameter('topK', value)}
                      />
                      <InferenceNumberSetting
                        key={`${draftTarget?.modelId}-${draftTarget?.variantId}-frequency-penalty`}
                        id="inference-frequency-penalty"
                        label={t('home.model.inference.frequencyPenalty')}
                        value={inferenceParameters.frequencyPenalty}
                        min={-2}
                        max={2}
                        step={0.1}
                        onCommit={(value) => saveInferenceParameter('frequencyPenalty', value)}
                      />
                      <InferenceNumberSetting
                        key={`${draftTarget?.modelId}-${draftTarget?.variantId}-presence-penalty`}
                        id="inference-presence-penalty"
                        label={t('home.model.inference.presencePenalty')}
                        value={inferenceParameters.presencePenalty}
                        min={-2}
                        max={2}
                        step={0.1}
                        onCommit={(value) => saveInferenceParameter('presencePenalty', value)}
                      />
                    </div>
                  </div>
                </>
              )}
            </CardContent>

            <CardFooter className="flex flex-wrap items-center justify-end gap-2 border-t">
              <Button
                type="button"
                variant="outline"
                className="mr-auto"
                disabled={activeDownload || isExecutionProviderBusy}
                onClick={() => setModelManagerOpen(true)}
              >
                <Database aria-hidden="true" className="size-4" />
                {t('home.model.manageModels')}
              </Button>
              {runtimeSnapshot.loadedModelId && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={controlsDisabled}
                  onClick={() => {
                    clearCommandError()
                    void unloadCurrentModel().catch(() => undefined)
                  }}
                >
                  {t('home.model.unload')}
                </Button>
              )}
              <Button
                type="button"
                disabled={
                  controlsDisabled ||
                  !draftTarget ||
                  !selectedModel ||
                  !selectedVariant ||
                  (isSelectedLoaded && isSelectedApplied)
                }
                onClick={() => {
                  if (!draftTarget) {
                    return
                  }
                  clearCommandError()
                  void applyModel(draftTarget).catch(() => undefined)
                }}
              >
                {modelCommand.status === 'running' && modelCommand.action === 'apply' && (
                  <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                )}
                {applyButtonLabel}
              </Button>
            </CardFooter>
          </Card>
        </div>
      </section>

      <ModelManagerDialog open={modelManagerOpen} onOpenChange={setModelManagerOpen} />
    </>
  )
}
