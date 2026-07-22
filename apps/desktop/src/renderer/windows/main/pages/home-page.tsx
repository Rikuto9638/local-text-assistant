import type { LucideIcon } from 'lucide-react'
import {
  Check,
  Clipboard,
  Cpu,
  FileInput,
  Gauge,
  MousePointer2,
  Server,
  Sparkles,
  Type,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@renderer/components/ui/badge'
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
import { Progress } from '@renderer/components/ui/progress'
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

import { mockAssistantState, mockModels, mockVariants } from '../mock-data'

type Feature = {
  id: keyof typeof mockAssistantState.featureEnabled
  nameKey: string
  descriptionKey: string
  icon: LucideIcon
  iconClassName: string
}

const features: Feature[] = [
  {
    id: 'autocomplete',
    nameKey: 'home.features.autocomplete.name',
    descriptionKey: 'home.features.autocomplete.description',
    icon: Type,
    iconClassName: 'bg-primary/10 text-primary',
  },
  {
    id: 'selectedText',
    nameKey: 'home.features.selectedText.name',
    descriptionKey: 'home.features.selectedText.description',
    icon: MousePointer2,
    iconClassName: 'bg-green-600/10 text-green-600',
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

function FeatureToggle({ feature }: { feature: Feature }): React.JSX.Element {
  const { t } = useTranslation()
  const Icon = feature.icon
  const name = t(feature.nameKey)
  const switchId = `feature-${feature.id}`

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
        defaultChecked={mockAssistantState.featureEnabled[feature.id]}
        aria-label={name}
      />
    </div>
  )
}

export function HomePage(): React.JSX.Element {
  const { t } = useTranslation()
  const [assistantEnabled, setAssistantEnabled] = useState<boolean>(mockAssistantState.enabled)
  const currentModel =
    mockModels.find((model) => model.id === mockAssistantState.currentModelId) ?? mockModels[0]
  const currentVariant =
    mockVariants.find((variant) => variant.id === mockAssistantState.currentVariantId) ??
    mockVariants[0]
  const runtimeStatus = [
    { label: t('home.runtime.foundryLocal'), value: t('home.runtime.ready'), icon: Server },
    { label: t('home.runtime.modelStatus'), value: t('home.runtime.loaded'), icon: Gauge },
    { label: t('home.runtime.currentModel'), value: currentModel.name, icon: Cpu },
    { label: t('home.runtime.variant'), value: currentVariant.name, icon: Sparkles },
  ] as const

  return (
    <section className="space-y-6 md:space-y-7">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground md:text-[28px]">
            {t('home.title')}
          </h1>
          <Badge
            variant="secondary"
            className="border border-green-600/15 bg-green-600/10 px-2.5 py-1 text-[11px] text-green-700"
          >
            <span aria-hidden="true" className="size-1.5 rounded-full bg-green-600" />
            {t('home.running')}
          </Badge>
        </div>
        <p className="max-w-2xl text-sm leading-6 text-muted-foreground">{t('home.description')}</p>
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
              onCheckedChange={setAssistantEnabled}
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
          {features.map((feature) => (
            <FeatureToggle key={feature.id} feature={feature} />
          ))}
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
            <div className="flex items-center gap-2.5">
              <div className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Cpu aria-hidden="true" className="size-[18px]" />
              </div>
              <div>
                <CardTitle className="font-semibold">{t('home.model.title')}</CardTitle>
                <CardDescription className="mt-0.5 text-xs">
                  {t('home.model.description')}
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-5">
            <div className="grid grid-cols-1 gap-4 @xl/main:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="model-select" className="text-xs">
                  {t('home.model.modelLabel')}
                </Label>
                <Select defaultValue={mockAssistantState.currentModelId}>
                  <SelectTrigger id="model-select" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {mockModels.map((model) => (
                      <SelectItem key={model.id} value={model.id}>
                        {model.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="variant-select" className="text-xs">
                  {t('home.model.variantLabel')}
                </Label>
                <Select defaultValue={mockAssistantState.currentVariantId}>
                  <SelectTrigger id="variant-select" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {mockVariants.map((variant) => (
                      <SelectItem key={variant.id} value={variant.id}>
                        {variant.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="rounded-lg bg-muted p-3.5">
              <div className="mb-3 flex items-center gap-2 text-xs">
                <span className="flex size-5 items-center justify-center rounded-full bg-green-600/12 text-green-600">
                  <Check aria-hidden="true" className="size-3" />
                </span>
                <span className="font-semibold text-foreground">
                  {t('home.model.readyToApply')}
                </span>
                <span className="ml-auto text-muted-foreground">
                  {mockAssistantState.readiness}%
                </span>
              </div>
              <Progress
                value={mockAssistantState.readiness}
                aria-label={t('home.model.readiness', { percent: mockAssistantState.readiness })}
              />
              <p className="mt-2.5 text-[11px] leading-5 text-muted-foreground">
                {t('home.model.available')}
              </p>
            </div>
          </CardContent>

          <CardFooter className="flex flex-wrap justify-end gap-2 border-t">
            <Button type="button" variant="outline">
              {t('home.model.manage')}
            </Button>
            <Button type="button">{t('home.model.apply')}</Button>
          </CardFooter>
        </Card>
      </div>
    </section>
  )
}
