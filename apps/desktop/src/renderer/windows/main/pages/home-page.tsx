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

type Feature = {
  name: string
  description: string
  enabled: boolean
  icon: LucideIcon
  iconClassName: string
}

const features: Feature[] = [
  {
    name: 'Text Autocomplete',
    description: 'Complete sentences naturally while you type.',
    enabled: true,
    icon: Type,
    iconClassName: 'bg-primary/10 text-primary',
  },
  {
    name: 'Selected Text Actions',
    description: 'Rewrite, summarize, or transform selected text.',
    enabled: true,
    icon: MousePointer2,
    iconClassName: 'bg-green-600/10 text-green-600',
  },
  {
    name: 'Clipboard Suggestions',
    description: 'Surface useful actions from copied content.',
    enabled: false,
    icon: Clipboard,
    iconClassName: 'bg-amber-600/10 text-amber-600',
  },
  {
    name: 'Form Filling',
    description: 'Help complete repetitive fields and responses.',
    enabled: false,
    icon: FileInput,
    iconClassName: 'bg-secondary text-secondary-foreground',
  },
]

const runtimeStatus = [
  { label: 'Foundry Local', value: 'Ready', icon: Server },
  { label: 'Model Status', value: 'Loaded', icon: Gauge },
  { label: 'Current Model', value: 'Phi-4 Mini Instruct', icon: Cpu },
  { label: 'Variant', value: 'GPU · INT4', icon: Sparkles },
] as const

function FeatureCard({ feature }: { feature: Feature }): React.JSX.Element {
  const Icon = feature.icon
  const switchId = `feature-${feature.name.toLowerCase().replaceAll(' ', '-')}`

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
          <Switch id={switchId} defaultChecked={feature.enabled} aria-label={feature.name} />
        </CardAction>
        <div className="space-y-1.5">
          <CardTitle>
            <Label htmlFor={switchId} className="cursor-pointer text-sm font-semibold">
              {feature.name}
            </Label>
          </CardTitle>
          <CardDescription className="min-h-10 text-xs leading-5">
            {feature.description}
          </CardDescription>
        </div>
      </CardHeader>
    </Card>
  )
}

export function HomePage(): React.JSX.Element {
  return (
    <section className="space-y-6 md:space-y-7">
      <div className="flex flex-col gap-4 @lg/main:flex-row @lg/main:items-center @lg/main:justify-between">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground md:text-[28px]">
            Home
          </h1>
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
            Control your local writing assistant and review its current runtime status.
          </p>
        </div>

        <div className="flex w-fit items-center gap-3 rounded-2xl border border-border/75 bg-white/72 px-3.5 py-2.5">
          <div className="min-w-0">
            <Label htmlFor="assistant-enabled" className="text-xs font-semibold">
              Assistant
            </Label>
            <Badge
              variant="secondary"
              className="mt-1 border border-green-600/15 bg-green-600/10 text-[10px] text-green-600"
            >
              <span aria-hidden="true" className="size-1.5 rounded-full bg-green-600" />
              Running
            </Badge>
          </div>
          <Switch id="assistant-enabled" defaultChecked aria-label="Enable assistant" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 @md/main:grid-cols-2 @4xl/main:grid-cols-4">
        {features.map((feature) => (
          <FeatureCard key={feature.name} feature={feature} />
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
                <CardTitle className="font-semibold">Runtime Status</CardTitle>
                <CardDescription className="mt-0.5 text-xs">
                  Local services and active model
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
                <CardTitle className="font-semibold">Model Selection</CardTitle>
                <CardDescription className="mt-0.5 text-xs">
                  Choose the local model and execution variant
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-5">
            <div className="grid grid-cols-1 gap-4 @xl/main:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="model-select" className="text-xs">
                  Model
                </Label>
                <Select defaultValue="phi-4-mini">
                  <SelectTrigger id="model-select" className="w-full bg-white/80">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="phi-4-mini">Phi-4 Mini Instruct</SelectItem>
                    <SelectItem value="phi-3.5-mini">Phi-3.5 Mini Instruct</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="variant-select" className="text-xs">
                  Variant
                </Label>
                <Select defaultValue="gpu-int4">
                  <SelectTrigger id="variant-select" className="w-full bg-white/80">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="gpu-int4">GPU · INT4</SelectItem>
                    <SelectItem value="cpu-int4">CPU · INT4</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="rounded-xl border border-primary/12 bg-primary/[0.045] p-3.5">
              <div className="mb-3 flex items-center gap-2 text-xs">
                <span className="flex size-5 items-center justify-center rounded-full bg-green-600/12 text-green-600">
                  <Check aria-hidden="true" className="size-3" />
                </span>
                <span className="font-semibold text-foreground">Ready to apply</span>
                <span className="ml-auto text-muted-foreground">72%</span>
              </div>
              <Progress value={72} aria-label="Model readiness 72 percent" />
              <p className="mt-2.5 text-[11px] leading-5 text-muted-foreground">
                The selected model is available locally. No download is required.
              </p>
            </div>
          </CardContent>

          <CardFooter className="flex flex-wrap justify-end gap-2 border-t border-border/60 pt-4">
            <Button type="button" variant="outline" className="rounded-lg bg-white/70 shadow-none">
              Manage Models
            </Button>
            <Button type="button" className="rounded-lg px-4 shadow-sm">
              Apply
            </Button>
          </CardFooter>
        </Card>
      </div>
    </section>
  )
}
