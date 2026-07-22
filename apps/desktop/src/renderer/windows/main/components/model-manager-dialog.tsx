import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  FolderOpen,
  HardDrive,
  LoaderCircle,
  Power,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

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
import { Progress } from '@renderer/components/ui/progress'
import { cn } from '@renderer/lib/utils'
import { useModelsStore } from '@renderer/stores/models-store'
import { useSettingsStore } from '@renderer/stores/settings-store'
import type {
  ModelCatalogItem,
  ModelCatalogVariant,
  ModelTarget,
} from '@shared/contracts/models'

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

function normalizeWindowsPathForComparison(value: string): string {
  const normalized = value.trim().split('/').join('\\')
  let end = normalized.length
  while (end > 3 && normalized[end - 1] === '\\') {
    end -= 1
  }
  return normalized.slice(0, end).toLocaleLowerCase()
}

function areWindowsPathsEquivalent(left: string, right: string): boolean {
  return normalizeWindowsPathForComparison(left) === normalizeWindowsPathForComparison(right)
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

function formatContextLength(contextLength: number | null): string | null {
  if (contextLength === null) {
    return null
  }
  return contextLength >= 1000
    ? `${Math.round(contextLength / 1000)}k context`
    : `${contextLength} context`
}

export function ModelManagerDialog({
  open,
  onOpenChange,
}: ModelManagerDialogProps): React.JSX.Element {
  const { t } = useTranslation()
  const [collapsedModels, setCollapsedModels] = useState<Set<string>>(new Set())
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null)
  const [openDirectoryError, setOpenDirectoryError] = useState<string | null>(null)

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
  const openStorageDirectory = useModelsStore((state) => state.openStorageDirectory)
  const clearCommandError = useModelsStore((state) => state.clearCommandError)

  const cachedVariants = catalogSnapshot.models.flatMap((model) =>
    model.variants.filter((variant) => variant.cached),
  )
  const cachedSizeMb = cachedVariants.reduce(
    (total, variant) => total + (variant.fileSizeMb ?? 0),
    0,
  )
  const committedDirectory = committedSettings?.models.storageDirectory ?? ''
  const runtimeDirectory = runtimeSnapshot.storageDirectory
  const restartRequired = Boolean(
    committedDirectory &&
      runtimeDirectory &&
      !areWindowsPathsEquivalent(committedDirectory, runtimeDirectory),
  )
  const activeDownload =
    downloadSnapshot.status === 'preparing' || downloadSnapshot.status === 'downloading'
  const isBusy =
    command.status === 'running' ||
    runtimeSnapshot.operation !== 'none' ||
    catalogSnapshot.status === 'refreshing'
  const operationError =
    command.error ??
    downloadSnapshot.error ??
    runtimeSnapshot.error ??
    catalogSnapshot.error ??
    openDirectoryError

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

  const handleOpenDirectory = async (): Promise<void> => {
    setOpenDirectoryError(null)
    try {
      await openStorageDirectory()
    } catch (error) {
      setOpenDirectoryError(error instanceof Error ? error.message : String(error))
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
                disabled={!runtimeDirectory}
                onClick={() => void handleOpenDirectory()}
              >
                <FolderOpen aria-hidden="true" className="size-3.5" />
                {t('home.modelManager.openStorageFolder')}
              </Button>
            </div>
          </div>

          <div className="space-y-4 border-b bg-muted/25 px-6 py-4">
            <div className="grid gap-3 @3xl/main:grid-cols-[minmax(0,1fr)_minmax(280px,0.65fr)]">
              <div className="flex min-w-0 items-start gap-3 rounded-xl border bg-background p-4">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <HardDrive aria-hidden="true" className="size-[18px]" />
                </div>
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">
                    {t('home.modelManager.storageLocation')}
                  </p>
                  <p className="break-all font-mono text-xs font-semibold text-foreground">
                    {runtimeDirectory || t('home.modelManager.notAvailable')}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {t('home.modelManager.cacheSummary', {
                      count: cachedVariants.length,
                      size: formatSize(cachedSizeMb),
                    })}
                  </p>
                </div>
              </div>

              {restartRequired ? (
                <div className="flex items-start gap-3 rounded-xl border border-amber-600/25 bg-amber-600/8 p-4">
                  <AlertTriangle
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-amber-700"
                  />
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-foreground">
                      {t('home.modelManager.restartRequired')}
                    </p>
                    <p className="text-[11px] leading-5 text-muted-foreground">
                      {t('home.modelManager.restartDescription')}
                    </p>
                  </div>
                </div>
              ) : null}
            </div>

            {operationError ? (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-xs text-destructive">
                <AlertTriangle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                <span className="min-w-0 break-words">{operationError}</span>
              </div>
            ) : null}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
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
            ) : (
              <div className="space-y-3">
                {catalogSnapshot.models.map((model) => {
                  const collapsed = collapsedModels.has(model.modelId)
                  return (
                    <section key={model.modelId} className="overflow-hidden rounded-xl border bg-card">
                      <button
                        type="button"
                        className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/45"
                        onClick={() => toggleModel(model.modelId)}
                      >
                        {collapsed ? (
                          <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                        ) : (
                          <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground" />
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
                          <div className="hidden grid-cols-[minmax(140px,1.4fr)_90px_minmax(120px,1fr)_80px_minmax(160px,1.2fr)_minmax(150px,auto)] gap-3 border-b bg-muted/25 px-4 py-2 text-[10px] font-medium text-muted-foreground @4xl/main:grid">
                            <span>{t('home.modelManager.columns.variant')}</span>
                            <span>{t('home.modelManager.columns.device')}</span>
                            <span>{t('home.modelManager.columns.provider')}</span>
                            <span>{t('home.modelManager.columns.size')}</span>
                            <span>{t('home.modelManager.columns.status')}</span>
                            <span className="text-right">{t('home.modelManager.columns.actions')}</span>
                          </div>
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
                              variant.executionProvider,
                              formatContextLength(variant.contextLength),
                            ].filter((value): value is string => Boolean(value))
                            const progress = downloadSnapshot.progress
                            const downloadedSize =
                              progress !== null && variant.fileSizeMb !== null
                                ? formatSize((variant.fileSizeMb * progress) / 100)
                                : null

                            return (
                              <div
                                key={variant.variantId}
                                className="grid gap-3 border-b px-4 py-3 last:border-b-0 @4xl/main:grid-cols-[minmax(140px,1.4fr)_90px_minmax(120px,1fr)_80px_minmax(160px,1.2fr)_minmax(150px,auto)] @4xl/main:items-center"
                              >
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-semibold text-foreground">
                                    {variant.displayName}
                                  </p>
                                  <p className="truncate text-[10px] text-muted-foreground">
                                    {variant.variantId}
                                  </p>
                                </div>
                                <span className="hidden truncate text-xs text-muted-foreground @4xl/main:block">
                                  {variant.deviceType ?? '—'}
                                </span>
                                <span className="hidden truncate text-xs text-muted-foreground @4xl/main:block">
                                  {variant.executionProvider ?? '—'}
                                </span>
                                <span className="hidden text-xs tabular-nums text-muted-foreground @4xl/main:block">
                                  {formatSize(variant.fileSizeMb)}
                                </span>

                                <div className="min-w-0 space-y-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {applied ? (
                                      <Badge className="h-5 px-1.5 text-[10px]">
                                        {t('home.modelManager.applied')}
                                      </Badge>
                                    ) : null}
                                    {loaded ? (
                                      <Badge variant="secondary" className="h-5 px-1.5 text-[10px] text-blue-700">
                                        {t('home.modelManager.loaded')}
                                      </Badge>
                                    ) : null}
                                    {variant.cached ? (
                                      <Badge variant="secondary" className="h-5 px-1.5 text-[10px] text-green-700">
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
                                        <LoaderCircle aria-hidden="true" className="size-3 animate-spin" />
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
                                    <p className="truncate text-[10px] text-muted-foreground @4xl/main:hidden">
                                      {metadata.join(' · ') || t('home.modelManager.metadataUnavailable')}
                                      {' · '}
                                      {formatSize(variant.fileSizeMb)}
                                    </p>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center justify-end gap-2">
                                  {downloading ? (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() => void cancelCurrentDownload().catch(() => undefined)}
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
                                        <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" />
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
                                          <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" />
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
                                        <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" />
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
              {t('home.modelManager.sizeDisclaimer')}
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
                    variant: pendingDelete.variant.displayName,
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
