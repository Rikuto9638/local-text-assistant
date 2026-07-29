import { BookOpenText, MessageSquareText } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@renderer/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@renderer/components/ui/card'
import { Label } from '@renderer/components/ui/label'
import { Textarea } from '@renderer/components/ui/textarea'
import { useSettingsStore } from '@renderer/stores/settings-store'

export function ProfilePage(): React.JSX.Element {
  const { t } = useTranslation()
  const [personalContext, setPersonalContext] = useState('')
  const [responseGuidelines, setResponseGuidelines] = useState('')
  const committedSettings = useSettingsStore((state) => state.committedSettings)
  const profileOperation = useSettingsStore((state) => state.operations.profile)
  const saveProfile = useSettingsStore((state) => state.saveProfile)
  const committedPersonalContext = committedSettings?.profile.personalContext
  const committedResponseGuidelines = committedSettings?.profile.responseGuidelines

  useEffect(() => {
    if (committedPersonalContext === undefined || committedResponseGuidelines === undefined) {
      return
    }
    setPersonalContext(committedPersonalContext)
    setResponseGuidelines(committedResponseGuidelines)
  }, [committedPersonalContext, committedResponseGuidelines])

  if (committedPersonalContext === undefined || committedResponseGuidelines === undefined) {
    return (
      <section className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        {t('profile.unavailable')}
      </section>
    )
  }

  const normalizedProfile = {
    personalContext: personalContext.trim(),
    responseGuidelines: responseGuidelines.trim(),
  }
  const isSaving = profileOperation.status === 'saving'

  const handleSave = async (): Promise<void> => {
    try {
      const settings = await saveProfile(normalizedProfile)
      setPersonalContext(settings.profile.personalContext)
      setResponseGuidelines(settings.profile.responseGuidelines)
    } catch {
      // The settings store reports the error and preserves this page's draft.
    }
  }

  return (
    <section className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground md:text-[28px]">
          {t('profile.title')}
        </h1>
        <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
          {t('profile.description')}
        </p>
      </div>

      <div className="grid gap-4">
        <Card>
          <CardHeader>
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <BookOpenText aria-hidden="true" className="size-[18px]" />
              </div>
              <div className="space-y-1">
                <CardTitle className="font-semibold">
                  {t('profile.personalContext.title')}
                </CardTitle>
                <CardDescription>{t('profile.personalContext.description')}</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              <Label htmlFor="personal-context">{t('profile.personalContext.label')}</Label>
              <Textarea
                id="personal-context"
                value={personalContext}
                disabled={isSaving}
                className="min-h-32 resize-y"
                placeholder={t('profile.personalContext.placeholder')}
                onChange={(event) => setPersonalContext(event.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
                <MessageSquareText aria-hidden="true" className="size-[18px]" />
              </div>
              <div className="space-y-1">
                <CardTitle className="font-semibold">
                  {t('profile.responseGuidelines.title')}
                </CardTitle>
                <CardDescription>{t('profile.responseGuidelines.description')}</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              <Label htmlFor="response-guidelines">{t('profile.responseGuidelines.label')}</Label>
              <Textarea
                id="response-guidelines"
                value={responseGuidelines}
                disabled={isSaving}
                className="min-h-32 resize-y"
                placeholder={t('profile.responseGuidelines.placeholder')}
                onChange={(event) => setResponseGuidelines(event.target.value)}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex justify-end">
        <Button type="button" disabled={isSaving} onClick={() => void handleSave()}>
          {t('profile.save')}
        </Button>
      </div>
    </section>
  )
}
