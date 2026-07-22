import type { ModelCatalogVariant } from '@shared/contracts/models'

const executionProviderLabels: Readonly<Record<string, string>> = {
  CPUExecutionProvider: 'CPU EP',
  CUDAExecutionProvider: 'CUDA',
  DmlExecutionProvider: 'DirectML',
  MIGraphXExecutionProvider: 'MIGraphX',
  NvTensorRTRTXExecutionProvider: 'TensorRT RTX',
  OpenVINOExecutionProvider: 'OpenVINO',
  QNNExecutionProvider: 'QNN',
  RyzenAILightExecutionProvider: 'Ryzen AI',
  VitisAIExecutionProvider: 'Vitis AI',
  WebGpuExecutionProvider: 'WebGPU',
}

export function formatExecutionProvider(executionProvider: string | null): string | null {
  if (executionProvider === null) {
    return null
  }

  const label =
    executionProviderLabels[executionProvider] ??
    executionProvider.replace(/ExecutionProvider$/, '')
  return label || 'Other'
}

export function formatVariantLabel(variant: ModelCatalogVariant): string {
  const parts = [
    variant.deviceType,
    formatExecutionProvider(variant.executionProvider),
    `v${variant.version}`,
  ].filter((value): value is string => Boolean(value))

  return parts.length > 0 ? parts.join(' · ') : variant.displayName
}
