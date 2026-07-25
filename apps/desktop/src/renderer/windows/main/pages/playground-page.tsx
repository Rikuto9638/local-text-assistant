import { Link } from '@tanstack/react-router'
import { Cpu, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@renderer/components/ui/card'
import { formatVariantLabel } from '@renderer/lib/model-variant'
import { useModelsStore } from '@renderer/stores/models-store'
import { usePlaygroundStore } from '@renderer/stores/playground-store'
import { useSettingsStore } from '@renderer/stores/settings-store'

import { PlaygroundEditor } from '../components/playground/playground-editor'
import { PlaygroundSettingsPanel } from '../components/playground/playground-settings-panel'

export function PlaygroundPage(): React.JSX.Element {
  const { t } = useTranslation()
  const text = usePlaygroundStore((state) => state.text)
  const textIsEdited = usePlaygroundStore((state) => state.textIsEdited)
  const setSampleText = usePlaygroundStore((state) => state.setSampleText)
  const cancelSuggestion = usePlaygroundStore((state) => state.cancelSuggestion)
  const cancelAction = usePlaygroundStore((state) => state.cancelAction)
  const committedSettings = useSettingsStore((state) => state.committedSettings)
  const catalogSnapshot = useModelsStore((state) => state.catalogSnapshot)
  const runtimeSnapshot = useModelsStore((state) => state.runtimeSnapshot)

  const sampleText = t('playground.sampleText')
  const modelLoaded = runtimeSnapshot.loadedModelId !== null
  const assistantEnabled = committedSettings?.assistant.enabled ?? false
  const autocompleteEnabled =
    assistantEnabled && Boolean(committedSettings?.assistant.features.autocomplete)
  const selectedTextEnabled =
    assistantEnabled && Boolean(committedSettings?.assistant.features.selectedText)
  const autocompleteAvailable = modelLoaded && autocompleteEnabled
  const selectedTextAvailable = modelLoaded && selectedTextEnabled

  const loadedModel = runtimeSnapshot.loadedModelId
    ? (catalogSnapshot.models.find((model) => model.modelId === runtimeSnapshot.loadedModelId) ??
      null)
    : null
  const loadedVariant = loadedModel
    ? (loadedModel.variants.find(
        (variant) => variant.variantId === runtimeSnapshot.loadedVariantId,
      ) ?? null)
    : null
  const modelLabel =
    loadedModel?.displayName ?? runtimeSnapshot.loadedModelId ?? t('playground.model.notLoaded')
  const variantLabel = loadedVariant
    ? formatVariantLabel(loadedVariant)
    : runtimeSnapshot.loadedVariantId

  useEffect(() => {
    if (!textIsEdited && text !== sampleText) {
      setSampleText(sampleText)
    }
  }, [sampleText, setSampleText, text, textIsEdited])

  useEffect(() => {
    if (!selectedTextAvailable) {
      cancelAction()
    }
  }, [cancelAction, selectedTextAvailable])

  const resetSample = (): void => {
    cancelSuggestion()
    cancelAction()
    setSampleText(sampleText)
  }

  return (
    <section className="space-y-6 md:space-y-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground md:text-[28px]">
            {t('playground.title')}
          </h1>
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
            {t('playground.description')}
          </p>
        </div>
        <Badge variant={modelLoaded ? 'secondary' : 'outline'} className="mt-1 h-6">
          <Cpu aria-hidden="true" />
          <span>{variantLabel ? `${modelLabel} · ${variantLabel}` : modelLabel}</span>
        </Badge>
      </div>

      {!modelLoaded ? (
        <Card size="sm">
          <CardHeader>
            <CardTitle>{t('playground.model.notLoadedTitle')}</CardTitle>
            <CardDescription>{t('playground.model.notLoadedDescription')}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" size="sm" render={<Link to="/" />}>
              {t('playground.model.goHome')}
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {!autocompleteEnabled || !selectedTextEnabled ? (
        <Card size="sm">
          <CardHeader>
            <CardTitle>{t('playground.features.disabledTitle')}</CardTitle>
            <CardDescription>
              {!assistantEnabled
                ? t('playground.features.assistantDisabled')
                : [
                    !autocompleteEnabled ? t('playground.features.autocompleteDisabled') : null,
                    !selectedTextEnabled ? t('playground.features.selectedTextDisabled') : null,
                  ]
                    .filter((message): message is string => Boolean(message))
                    .join(' ')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" size="sm" render={<Link to="/" />}>
              {t('playground.features.goHome')}
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 gap-4 @4xl/main:grid-cols-[minmax(0,1fr)_21rem]">
        <Card className="overflow-visible">
          <CardHeader>
            <CardTitle>{t('playground.editor.title')}</CardTitle>
            <CardDescription>{t('playground.editor.description')}</CardDescription>
            <CardAction>
              <Button type="button" variant="outline" size="sm" onClick={resetSample}>
                <RotateCcw aria-hidden="true" />
                {t('playground.resetSample')}
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            <PlaygroundEditor
              disabled={!modelLoaded}
              autocompleteAvailable={autocompleteAvailable}
              selectedTextAvailable={selectedTextAvailable}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <SlidersHorizontal aria-hidden="true" className="size-4 text-primary" />
              <CardTitle>{t('playground.settings.title')}</CardTitle>
            </div>
            <CardDescription>{t('playground.settings.description')}</CardDescription>
          </CardHeader>
          <PlaygroundSettingsPanel />
        </Card>
      </div>
    </section>
  )
}
