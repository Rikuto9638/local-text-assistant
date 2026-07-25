import { Input } from '@renderer/components/ui/input'
import { Label } from '@renderer/components/ui/label'
import { CardContent } from '@renderer/components/ui/card'
import { Separator } from '@renderer/components/ui/separator'
import { Switch } from '@renderer/components/ui/switch'
import { usePlaygroundStore } from '@renderer/stores/playground-store'
import { useTranslation } from 'react-i18next'

type NumberSettingProps = {
  id: string
  label: string
  value: number
  min: number
  max: number
  step: number
  integer?: boolean
  onChange: (value: number) => void
}

function NumberSetting({
  id,
  label,
  value,
  min,
  max,
  step,
  integer = false,
  onChange,
}: NumberSettingProps): React.JSX.Element {
  const clamp = (): void => {
    const nextValue = Math.min(max, Math.max(min, value))
    onChange(integer ? Math.round(nextValue) : nextValue)
  }

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.currentTarget.value))}
        onBlur={clamp}
      />
    </div>
  )
}

export function PlaygroundSettingsPanel(): React.JSX.Element {
  const { t } = useTranslation()
  const parameters = usePlaygroundStore((state) => state.parameters)
  const autoCompleteEnabled = usePlaygroundStore((state) => state.autoCompleteEnabled)
  const autoCompleteDelayMs = usePlaygroundStore((state) => state.autoCompleteDelayMs)
  const lastRun = usePlaygroundStore((state) => state.lastRun)
  const setParameters = usePlaygroundStore((state) => state.setParameters)
  const setAutoCompleteEnabled = usePlaygroundStore((state) => state.setAutoCompleteEnabled)
  const setAutoCompleteDelayMs = usePlaygroundStore((state) => state.setAutoCompleteDelayMs)

  return (
    <CardContent className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-0.5">
          <Label htmlFor="playground-autocomplete-enabled">
            {t('playground.settings.autocompleteEnabled')}
          </Label>
          <p className="text-xs leading-5 text-muted-foreground">
            {t('playground.settings.autocompleteEnabledDescription')}
          </p>
        </div>
        <Switch
          id="playground-autocomplete-enabled"
          checked={autoCompleteEnabled}
          onCheckedChange={setAutoCompleteEnabled}
        />
      </div>

      <Separator />

      <div className="grid grid-cols-1 gap-4 @xl/main:grid-cols-2 @4xl/main:grid-cols-1">
        <NumberSetting
          id="playground-temperature"
          label={t('playground.settings.temperature')}
          value={parameters.temperature}
          min={0}
          max={2}
          step={0.1}
          onChange={(temperature) => setParameters({ temperature })}
        />
        <NumberSetting
          id="playground-top-p"
          label={t('playground.settings.topP')}
          value={parameters.topP}
          min={0}
          max={1}
          step={0.05}
          onChange={(topP) => setParameters({ topP })}
        />
        <NumberSetting
          id="playground-autocomplete-tokens"
          label={t('playground.settings.autocompleteMaxTokens')}
          value={parameters.autocompleteMaxTokens}
          min={1}
          max={1024}
          step={1}
          integer
          onChange={(autocompleteMaxTokens) => setParameters({ autocompleteMaxTokens })}
        />
        <NumberSetting
          id="playground-action-tokens"
          label={t('playground.settings.actionMaxTokens')}
          value={parameters.actionMaxTokens}
          min={1}
          max={4096}
          step={1}
          integer
          onChange={(actionMaxTokens) => setParameters({ actionMaxTokens })}
        />
        <NumberSetting
          id="playground-autocomplete-delay"
          label={t('playground.settings.autocompleteDelay')}
          value={autoCompleteDelayMs}
          min={100}
          max={3000}
          step={100}
          integer
          onChange={setAutoCompleteDelayMs}
        />
      </div>

      <Separator />

      <div className="space-y-3">
        <h3 className="text-sm font-medium">{t('playground.metrics.title')}</h3>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">{t('playground.metrics.duration')}</dt>
          <dd className="text-right font-medium tabular-nums">
            {lastRun
              ? t('playground.metrics.milliseconds', { count: lastRun.durationMs })
              : t('playground.metrics.unavailable')}
          </dd>
          <dt className="text-muted-foreground">{t('playground.metrics.promptTokens')}</dt>
          <dd className="text-right font-medium tabular-nums">
            {lastRun?.promptTokens ?? t('playground.metrics.unavailable')}
          </dd>
          <dt className="text-muted-foreground">{t('playground.metrics.completionTokens')}</dt>
          <dd className="text-right font-medium tabular-nums">
            {lastRun?.completionTokens ?? t('playground.metrics.unavailable')}
          </dd>
        </dl>
      </div>
    </CardContent>
  )
}
