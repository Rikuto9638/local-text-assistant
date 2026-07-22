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
import { useTranslation } from 'react-i18next'

import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import {
  Card,
  CardAction,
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

function FeatureCard({ feature }: { feature: Feature }): React.JSX.Element {
  const { t } = useTranslation()
  const Icon = feature.icon
  const name = t(feature.nameKey)
  const switchId = `feature-${feature.id}`

  return (
    <Card className="h-full rounded-2xl border border-border/70 bg-card shadow-[0_7px_20px_rgb(51_65_85/0.03)] ring-0">
      <CardHeader className="gap-4">
        <div
          className={cn(
            'flex size-10 items-center justify-center rounded-xl',
            feature.iconClassName,
          )}
        >
          <Icon aria-hidden="true" className="size-[18px]" />
        </div>
        <CardAction>
          <Switch
            id={switchId}
            defaultChecked={mockAssistantState.featureEnabled[feature.id]}
            aria-label={name}
          />
        </CardAction>
        <div className="space-y-1.5">
          <CardTitle>
            <Label htmlFor={switchId} className="cursor-pointer text-sm font-semibold">
              {name}
            </Label>
          </CardTitle>
          <CardDescription className="min-h-10 text-xs leading-5">
            {t(feature.descriptionKey)}
          </CardDescription>
        </div>
      </CardHeader>
    </Card>
  )
}

export function HomePage(): React.JSX.Element {
  const { t } = useTranslation()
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
      <div className="flex flex-col gap-4 @lg/main:flex-row @lg/main:items-center @lg/main:justify-between">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground md:text-[28px]">
            {t('home.title')}
          </h1>
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
            {t('home.description')}
          </p>
        </div>

        <div className="flex w-fit items-center gap-3 rounded-2xl border border-border/75 bg-white/72 px-3.5 py-2.5">
          <div className="min-w-0">
            <Label htmlFor="assistant-enabled" className="text-xs font-semibold">
              {t('home.assistant')}
            </Label>
            <Badge
              variant="secondary"
              className="mt-1 border border-green-600/15 bg-green-600/10 text-[10px] text-green-600"
            >
              <span aria-hidden="true" className="size-1.5 rounded-full bg-green-600" />
              {t('home.running')}
            </Badge>
          </div>
          <Switch
            id="assistant-enabled"
            defaultChecked={mockAssistantState.enabled}
            aria-label={t('home.enableAssistant')}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 @md/main:grid-cols-2 @4xl/main:grid-cols-4">
        {features.map((feature) => (
          <FeatureCard key={feature.id} feature={feature} />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 @4xl/main:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <Card className="rounded-2xl border border-border/75 bg-card shadow-[0_8px_24px_rgb(51_65_85/0.035)] ring-0">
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

        <Card className="rounded-2xl border border-border/75 bg-card shadow-[0_8px_24px_rgb(51_65_85/0.035)] ring-0">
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
                  <SelectTrigger id="model-select" className="w-full bg-white/80">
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
                  <SelectTrigger id="variant-select" className="w-full bg-white/80">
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

            <div className="rounded-xl border border-primary/12 bg-primary/[0.045] p-3.5">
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

          <CardFooter className="flex flex-wrap justify-end gap-2 border-t border-border/60 pt-4">
            <Button type="button" variant="outline" className="rounded-lg bg-white/70 shadow-none">
              {t('home.model.manage')}
            </Button>
            <Button type="button" className="rounded-lg px-4 shadow-sm">
              {t('home.model.apply')}
            </Button>
          </CardFooter>
        </Card>
      </div>
    </section>
  )
}
