import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  FolderOpen,
  LoaderCircle,
  Power,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@renderer/components/ui/dialog'
import { Input } from '@renderer/components/ui/input'
import { Progress } from '@renderer/components/ui/progress'
import { formatError } from '@renderer/lib/format-error'
import { formatExecutionProvider, formatVariantLabel } from '@renderer/lib/model-variant'
import { cn } from '@renderer/lib/utils'
import { useModelsStore } from '@renderer/stores/models-store'
import { useSettingsStore } from '@renderer/stores/settings-store'
import type { ModelCatalogItem, ModelCatalogVariant, ModelTarget } from '@shared/contracts/models'

type ModelManagerDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

type PendingDelete = {
  model: ModelCatalogItem
  variant: ModelCatalogVariant
  target: ModelTarget
}

function targetsMatch(left: ModelTarget | null, right: ModelTarget): boolean {
  return left?.modelId === right.modelId && left.variantId === right.variantId
}

function formatSize(fileSizeMb: number | null): string {
  if (fileSizeMb === null) {
    return '—'
  }
  if (fileSizeMb >= 1024) {
    return `${(fileSizeMb / 1024).toFixed(fileSizeMb >= 10240 ? 1 : 2)} GB`
  }
  return `${Math.round(fileSizeMb)} MB`
}

export function ModelManagerDialog({
  open,
  onOpenChange,
}: ModelManagerDialogProps): React.JSX.Element {
  const { t } = useTranslation()
  const [collapsedModels, setCollapsedModels] = useState<Set<string>>(new Set())
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null)
  const [searchQuery, setSearchQuery] = useState('')

  const committedSettings = useSettingsStore((state) => state.committedSettings)
  const catalogSnapshot = useModelsStore((state) => state.catalogSnapshot)
  const runtimeSnapshot = useModelsStore((state) => state.runtimeSnapshot)
  const downloadSnapshot = useModelsStore((state) => state.downloadSnapshot)
  const command = useModelsStore((state) => state.command)
  const refreshCatalog = useModelsStore((state) => state.refreshCatalog)
  const downloadSelectedModel = useModelsStore((state) => state.downloadSelectedModel)
  const loadSelectedModel = useModelsStore((state) => state.loadSelectedModel)
  const unloadCurrentModel = useModelsStore((state) => state.unloadCurrentModel)
  const removeCachedModel = useModelsStore((state) => state.removeCachedModel)
  const cancelCurrentDownload = useModelsStore((state) => state.cancelCurrentDownload)
  const openAppDataDirectory = useModelsStore((state) => state.openAppDataDirectory)
  const clearCommandError = useModelsStore((state) => state.clearCommandError)

  const cachedVariants = catalogSnapshot.models.flatMap((model) =>
    model.variants.filter((variant) => variant.cached),
  )
  const cachedSizeMb = cachedVariants.reduce(
    (total, variant) => total + (variant.fileSizeMb ?? 0),
    0,
  )
  const appDataDirectory = runtimeSnapshot.appDataDirectory
  const activeDownload =
    downloadSnapshot.status === 'preparing' || downloadSnapshot.status === 'downloading'
  const normalizedSearchQuery = searchQuery.trim().toLocaleLowerCase()
  const filteredModels = normalizedSearchQuery
    ? catalogSnapshot.models.flatMap((model) => {
        const modelMatches = [model.alias, model.displayName].some((value) =>
          value.toLocaleLowerCase().includes(normalizedSearchQuery),
        )
        const variants = modelMatches
          ? model.variants
          : model.variants.filter((variant) =>
              formatVariantLabel(variant).toLocaleLowerCase().includes(normalizedSearchQuery),
            )
        return variants.length > 0 ? [{ ...model, variants }] : []
      })
    : catalogSnapshot.models
  const executionProvidersBusy =
    runtimeSnapshot.executionProviderStatus === 'preparing' ||
    runtimeSnapshot.executionProviderStatus === 'downloading'
  const isBusy =
    executionProvidersBusy ||
    command.status === 'running' ||
    runtimeSnapshot.operation !== 'none' ||
    catalogSnapshot.status === 'refreshing'

  const toggleModel = (modelId: string): void => {
    setCollapsedModels((current) => {
      const next = new Set(current)
      if (next.has(modelId)) {
        next.delete(modelId)
      } else {
        next.add(modelId)
      }
      return next
    })
  }

  const handleOpenAppData = async (): Promise<void> => {
    try {
      await openAppDataDirectory()
    } catch (error) {
      toast.error(formatError(error, 'Failed to open the application data directory.'))
    }
  }

  const handleDelete = async (): Promise<void> => {
    if (!pendingDelete) {
      return
    }
    clearCommandError()
    try {
      await removeCachedModel(pendingDelete.target)
      setPendingDelete(null)
    } catch {
      return
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className="flex max-h-[min(82vh,760px)] max-w-[min(940px,calc(100vw-2rem))] grid-rows-none flex-col gap-0 overflow-hidden p-0"
          aria-describedby="model-manager-description"
        >
          <div className="flex flex-wrap items-start gap-4 border-b px-6 py-5 pr-14">
            <DialogHeader className="min-w-0 flex-1">
              <DialogTitle>{t('home.modelManager.title')}</DialogTitle>
              <DialogDescription id="model-manager-description">
                {t('home.modelManager.description')}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isBusy}
                onClick={() => {
                  clearCommandError()
                  void refreshCatalog().catch(() => undefined)
                }}
              >
                <RefreshCw
                  aria-hidden="true"
                  className={cn(
                    'size-3.5',
                    catalogSnapshot.status === 'refreshing' && 'animate-spin',
                  )}
                />
                {t('home.modelManager.refresh')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!appDataDirectory}
                onClick={() => void handleOpenAppData()}
              >
                <FolderOpen aria-hidden="true" className="size-3.5" />
                {t('home.modelManager.openAppDataFolder')}
              </Button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
            <div className="relative mb-4">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                value={searchQuery}
                className="pl-9"
                placeholder={t('home.modelManager.searchPlaceholder')}
                aria-label={t('home.modelManager.searchPlaceholder')}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
            </div>
            {catalogSnapshot.models.length === 0 ? (
              <div className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-xl border border-dashed text-center">
                <Database aria-hidden="true" className="size-8 text-muted-foreground" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-foreground">
                    {t('home.modelManager.emptyTitle')}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t('home.modelManager.emptyDescription')}
                  </p>
                </div>
              </div>
            ) : filteredModels.length === 0 ? (
              <div className="flex min-h-48 items-center justify-center rounded-xl border border-dashed px-4 text-center text-sm text-muted-foreground">
                {t('home.modelManager.noSearchResults')}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredModels.map((model) => {
                  const collapsed = collapsedModels.has(model.modelId)
                  return (
                    <section
                      key={model.modelId}
                      className="overflow-hidden rounded-xl border bg-card"
                    >
                      <button
                        type="button"
                        className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/45"
                        onClick={() => toggleModel(model.modelId)}
                      >
                        {collapsed ? (
                          <ChevronRight
                            aria-hidden="true"
                            className="size-4 text-muted-foreground"
                          />
                        ) : (
                          <ChevronDown
                            aria-hidden="true"
                            className="size-4 text-muted-foreground"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {model.displayName}
                          </p>
                          {model.publisher ? (
                            <p className="truncate text-[11px] text-muted-foreground">
                              {model.publisher}
                            </p>
                          ) : null}
                        </div>
                        <Badge variant="secondary" className="text-[10px]">
                          {t('home.modelManager.variantCount', { count: model.variants.length })}
                        </Badge>
                      </button>

                      {!collapsed ? (
                        <div className="border-t">
                          {model.variants.map((variant) => {
                            const target: ModelTarget = {
                              modelId: model.modelId,
                              variantId: variant.variantId,
                            }
                            const loaded =
                              runtimeSnapshot.loadedModelId === model.modelId &&
                              runtimeSnapshot.loadedVariantId === variant.variantId
                            const applied = Boolean(
                              committedSettings?.models.hasAppliedSelection &&
                              committedSettings.models.selectedModelId === model.modelId &&
                              committedSettings.models.selectedVariantId === variant.variantId,
                            )
                            const downloading =
                              activeDownload && targetsMatch(downloadSnapshot.target, target)
                            const targetCommand =
                              command.status === 'running' && targetsMatch(command.target, target)
                            const metadata = [
                              variant.deviceType,
                              formatExecutionProvider(variant.executionProvider),
                              formatSize(variant.fileSizeMb),
                            ].filter((value): value is string => Boolean(value))
                            const progress = downloadSnapshot.progress
                            const downloadedSize =
                              progress !== null && variant.fileSizeMb !== null
                                ? formatSize((variant.fileSizeMb * progress) / 100)
                                : null

                            return (
                              <div
                                key={variant.variantId}
                                className="flex flex-wrap items-center gap-4 border-b px-4 py-3 last:border-b-0"
                              >
                                <div className="min-w-56 flex-1 space-y-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <p className="mr-1 truncate text-xs font-semibold text-foreground">
                                      {formatVariantLabel(variant)}
                                    </p>
                                    {applied ? (
                                      <Badge className="h-5 px-1.5 text-[10px]">
                                        {t('home.modelManager.applied')}
                                      </Badge>
                                    ) : null}
                                    {loaded ? (
                                      <Badge
                                        variant="secondary"
                                        className="h-5 px-1.5 text-[10px] text-blue-700"
                                      >
                                        {t('home.modelManager.loaded')}
                                      </Badge>
                                    ) : null}
                                    {variant.cached ? (
                                      <Badge
                                        variant="secondary"
                                        className="h-5 px-1.5 text-[10px] text-green-700"
                                      >
                                        {t('home.modelManager.cached')}
                                      </Badge>
                                    ) : (
                                      <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                                        {t('home.modelManager.notCached')}
                                      </Badge>
                                    )}
                                  </div>
                                  {downloading ? (
                                    <div className="space-y-1.5">
                                      <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                                        <LoaderCircle
                                          aria-hidden="true"
                                          className="size-3 animate-spin"
                                        />
                                        <span>
                                          {downloadSnapshot.status === 'preparing'
                                            ? t('home.modelManager.preparingDownload')
                                            : t('home.modelManager.downloading', {
                                                progress:
                                                  progress === null ? '—' : Math.round(progress),
                                              })}
                                          {downloadedSize
                                            ? ` · ${downloadedSize} / ${formatSize(variant.fileSizeMb)}`
                                            : ''}
                                        </span>
                                      </div>
                                      <Progress value={progress} className="gap-0" />
                                    </div>
                                  ) : (
                                    <p className="truncate text-[10px] text-muted-foreground">
                                      {metadata.join(' · ') ||
                                        t('home.modelManager.metadataUnavailable')}
                                    </p>
                                  )}
                                </div>

                                <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-2">
                                  {downloading ? (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() =>
                                        void cancelCurrentDownload().catch(() => undefined)
                                      }
                                    >
                                      {t('home.modelManager.cancel')}
                                    </Button>
                                  ) : loaded ? (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      disabled={isBusy}
                                      onClick={() => {
                                        clearCommandError()
                                        void unloadCurrentModel().catch(() => undefined)
                                      }}
                                    >
                                      {targetCommand ? (
                                        <LoaderCircle
                                          aria-hidden="true"
                                          className="size-3.5 animate-spin"
                                        />
                                      ) : (
                                        <Power aria-hidden="true" className="size-3.5" />
                                      )}
                                      {t('home.modelManager.unload')}
                                    </Button>
                                  ) : variant.cached ? (
                                    <>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={isBusy}
                                        onClick={() => {
                                          clearCommandError()
                                          void loadSelectedModel(target).catch(() => undefined)
                                        }}
                                      >
                                        {targetCommand && command.action === 'load' ? (
                                          <LoaderCircle
                                            aria-hidden="true"
                                            className="size-3.5 animate-spin"
                                          />
                                        ) : null}
                                        {t('home.modelManager.load')}
                                      </Button>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="text-destructive hover:text-destructive"
                                        disabled={isBusy}
                                        onClick={() => setPendingDelete({ model, variant, target })}
                                      >
                                        <Trash2 aria-hidden="true" className="size-3.5" />
                                        {t('home.modelManager.delete')}
                                      </Button>
                                    </>
                                  ) : (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      disabled={isBusy}
                                      onClick={() => {
                                        clearCommandError()
                                        void downloadSelectedModel(target).catch(() => undefined)
                                      }}
                                    >
                                      {targetCommand && command.action === 'download' ? (
                                        <LoaderCircle
                                          aria-hidden="true"
                                          className="size-3.5 animate-spin"
                                        />
                                      ) : (
                                        <Download aria-hidden="true" className="size-3.5" />
                                      )}
                                      {t('home.modelManager.download')}
                                    </Button>
                                  )}
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      ) : null}
                    </section>
                  )
                })}
              </div>
            )}
          </div>

          <DialogFooter className="items-center border-t px-6 py-4 sm:justify-between">
            <p className="text-[11px] text-muted-foreground">
              {t('home.modelManager.cacheSummary', {
                count: cachedVariants.length,
                size: formatSize(cachedSizeMb),
              })}
            </p>
            <DialogClose render={<Button type="button" variant="outline" />}>
              {t('home.modelManager.close')}
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={pendingDelete !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setPendingDelete(null)
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('home.modelManager.deleteConfirm.title')}</DialogTitle>
            <DialogDescription>
              {pendingDelete
                ? t('home.modelManager.deleteConfirm.description', {
                    model: pendingDelete.model.displayName,
                    variant: formatVariantLabel(pendingDelete.variant),
                  })
                : ''}
            </DialogDescription>
          </DialogHeader>
          {pendingDelete &&
          committedSettings?.models.hasAppliedSelection &&
          committedSettings.models.selectedModelId === pendingDelete.model.modelId &&
          committedSettings.models.selectedVariantId === pendingDelete.variant.variantId ? (
            <div className="flex items-start gap-2 rounded-lg border border-amber-600/25 bg-amber-600/8 p-3 text-xs text-muted-foreground">
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-700" />
              {t('home.modelManager.deleteConfirm.appliedWarning')}
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPendingDelete(null)}>
              {t('home.modelManager.deleteConfirm.cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={command.status === 'running'}
              onClick={() => void handleDelete()}
            >
              {command.status === 'running' && command.action === 'remove' ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <Trash2 aria-hidden="true" className="size-4" />
              )}
              {t('home.modelManager.deleteConfirm.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
