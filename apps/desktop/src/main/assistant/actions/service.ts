import { clipboard } from 'electron'
import { randomUUID } from 'node:crypto'

import type { AssistantActionParameters } from '@shared/contracts/assistant-actions'
import type { ContextInspection, PhysicalRect, RichContextCapture } from '@shared/contracts/context'
import { actionShortcutIdByAction } from '@shared/contracts/settings'
import type {
  ActionGroup,
  AssistantAction,
  MenuSurfaceViewState,
  ResultSurfaceViewState,
  SurfaceActionInput,
  SurfaceParametersInput,
  SurfaceResultCommandInput,
  SurfaceViewState,
} from '@shared/contracts/surface'
import type { AssistantSettings, SurfaceNavigationRequested } from '../dependencies'
import type {
  BrowserModelContext,
  LanguagePolicy,
  ModelTextTarget,
  NativeModelContext,
} from '../model'
import { projectBrowserContext, projectNativeContext } from '../context/projection'
import type { SurfaceLease } from '../overlay/ports'
import type { BrowserInteractionSession, InteractionSession } from '../interaction'
import { AssistantExecutionError, type AssistantExecutor } from '../executor'
import type { GenerationEvent, GenerationFinishReason } from '../inference/generation'
import { hasRequiredActionContent, isSameContextTarget } from './context-capture'
import type { ActionContextPort, ActionSurfacePort } from './ports'

type ActiveActionSurface = {
  lease: SurfaceLease
  state: Exclude<SurfaceViewState, { kind: 'completion' }>
  anchor: PhysicalRect
  inspection: ContextInspection | null
  interaction: InteractionSession | null
  disposeInvalidated: (() => void) | null
  workArea: PhysicalRect | null
}

type ActiveOperation = {
  operationId: string
  abortController: AbortController
}

type PreparedActionBase = {
  action: AssistantAction
  anchor: PhysicalRect
  workArea: PhysicalRect
  menu: MenuSurfaceViewState
  parameters: AssistantActionParameters
  original: string
  behavior: ResultSurfaceViewState['behavior']
  canApply: boolean
}

type NativePreparedAction = PreparedActionBase & {
  kind: 'native-application'
  capture: RichContextCapture
  inspection: ContextInspection
  modelContext: NativeModelContext
  applyErrorCode: string | null
}

type BrowserPreparedAction = PreparedActionBase & {
  kind: 'browser-page'
  modelContext: BrowserModelContext | null
  snapshotSource: 'captured' | 'cache' | null
  interaction: BrowserInteractionSession | null
  applyErrorCode: string | null
}

type PreparedAction = NativePreparedAction | BrowserPreparedAction

type ResultSession = {
  prepared: PreparedAction
  result: string
}

type ErrorRecovery = 'nativeCapture' | 'browserCapture' | 'execute'

type NativeCaptureRequest = {
  action: AssistantAction
  menu: MenuSurfaceViewState
  anchor: PhysicalRect
  inspection: ContextInspection
}

const parameterKindByAction = {
  translate: 'targetLanguage',
  ask: 'question',
  draft: 'instruction',
} as const

function needsParameters(action: AssistantAction): action is keyof typeof parameterKindByAction {
  return action in parameterKindByAction
}

function initialParameters(action: AssistantAction): AssistantActionParameters {
  if (action === 'translate') {
    return { kind: 'translate', targetLanguage: '' }
  }
  if (action === 'ask') {
    return { kind: 'ask', question: '' }
  }
  if (action === 'draft') {
    return { kind: 'draft', instruction: '' }
  }
  return { kind: 'none' }
}

function parameterValue(parameters: AssistantActionParameters): string {
  switch (parameters.kind) {
    case 'translate':
      return parameters.targetLanguage
    case 'ask':
      return parameters.question
    case 'draft':
      return parameters.instruction
    case 'none':
      return ''
  }
}

function resultBehavior(
  action: AssistantAction,
  capture: RichContextCapture,
): ResultSurfaceViewState['behavior'] {
  if (action === 'explain' || action === 'summarize' || action === 'ask') {
    return 'preview'
  }
  if (capture.selection.status === 'present') {
    return capture.control.isEditable && capture.control.isReadOnly !== true
      ? 'replaceSelection'
      : 'preview'
  }
  if (action === 'draft' || action === 'continue') {
    return 'insertAtCaret'
  }
  return 'replaceInput'
}

function originalText(capture: RichContextCapture): string {
  return capture.selection.status === 'present' ? capture.selection.text : capture.input.text
}

function browserResultBehavior(
  action: AssistantAction,
  context: BrowserModelContext,
): ResultSurfaceViewState['behavior'] {
  const editorKind = context.interaction.editor?.kind
  if (editorKind && !['input', 'textarea', 'contenteditable'].includes(editorKind)) {
    return 'preview'
  }
  if (action === 'explain' || action === 'summarize' || action === 'ask') {
    return 'preview'
  }
  if (context.interaction.selection.status === 'present') {
    return context.interaction.geometry.focusedElement.isEditable ? 'replaceSelection' : 'preview'
  }
  if (action === 'draft' || action === 'continue') {
    return 'insertAtCaret'
  }
  return 'replaceInput'
}

function browserOriginalText(context: BrowserModelContext): string {
  return context.interaction.selection.status === 'present'
    ? context.interaction.selection.text
    : (context.interaction.editor?.value ?? '')
}

function nativeModelTarget(prepared: NativePreparedAction): ModelTextTarget {
  const { behavior, capture, original } = prepared
  if (behavior === 'replaceSelection') {
    return {
      operation: behavior,
      text: capture.selection.text,
      before: capture.surroundingText.before,
      after: capture.surroundingText.after,
      beforeTruncated: capture.surroundingText.beforeTruncated,
      afterTruncated: capture.surroundingText.afterTruncated,
    }
  }
  if (behavior === 'insertAtCaret') {
    return {
      operation: behavior,
      text: '',
      before: capture.caret.before,
      after: capture.caret.after,
      beforeTruncated: capture.caret.beforeTruncated,
      afterTruncated: capture.caret.afterTruncated,
    }
  }
  return {
    operation: behavior,
    text: original,
    before: '',
    after: '',
    beforeTruncated: false,
    afterTruncated: false,
  }
}

function browserEditorOffsets(context: BrowserModelContext): {
  before: string
  selected: string
  after: string
} | null {
  const editor = context.interaction.editor
  if (
    !editor ||
    editor.selectionStart === null ||
    editor.selectionEnd === null ||
    editor.selectionStart > editor.selectionEnd ||
    editor.selectionEnd > editor.value.length
  ) {
    return null
  }
  return {
    before: editor.value.slice(0, editor.selectionStart),
    selected: editor.value.slice(editor.selectionStart, editor.selectionEnd),
    after: editor.value.slice(editor.selectionEnd),
  }
}

function browserModelTarget(prepared: BrowserPreparedAction): ModelTextTarget {
  const context = prepared.modelContext
  if (!context) {
    throw new Error('The browser model context is unavailable.')
  }
  const { behavior, original } = prepared
  const editor = context.interaction.editor
  const offsets = browserEditorOffsets(context)
  if (behavior === 'replaceInput') {
    if (!editor) {
      throw new Error('The browser editor target is unavailable for replaceInput.')
    }
    return {
      operation: behavior,
      text: editor.value,
      before: '',
      after: '',
      beforeTruncated: false,
      afterTruncated: false,
    }
  }
  if (behavior === 'insertAtCaret') {
    if (!offsets || offsets.selected.length > 0) {
      throw new Error('The browser caret boundaries are unavailable for insertAtCaret.')
    }
    return {
      operation: behavior,
      text: '',
      before: offsets.before,
      after: offsets.after,
      beforeTruncated: false,
      afterTruncated: false,
    }
  }
  if (behavior === 'replaceSelection') {
    if (
      !offsets ||
      context.interaction.selection.status !== 'present' ||
      offsets.selected !== context.interaction.selection.text
    ) {
      throw new Error('The browser selection boundaries are unavailable for replaceSelection.')
    }
    return {
      operation: behavior,
      text: offsets.selected,
      before: offsets.before,
      after: offsets.after,
      beforeTruncated: false,
      afterTruncated: false,
    }
  }
  return {
    operation: behavior,
    text: original,
    before: offsets?.before ?? '',
    after: offsets?.after ?? '',
    beforeTruncated: false,
    afterTruncated: false,
  }
}

function modelTarget(prepared: PreparedAction): ModelTextTarget {
  return prepared.kind === 'native-application'
    ? nativeModelTarget(prepared)
    : browserModelTarget(prepared)
}

function textLength(value: string): number {
  return Array.from(value).length
}

function browserEditError(code: 'target-invalid' | 'unsupported' | 'rejected' | 'failed'): string {
  if (code === 'target-invalid') {
    return 'contextInvalid'
  }
  if (code === 'unsupported') {
    return 'editUnsupported'
  }
  return 'textEditFailed'
}

function languagePolicy(
  action: AssistantAction,
  parameters: AssistantActionParameters,
  appLanguage: 'en' | 'ja',
): LanguagePolicy {
  if (action === 'translate' && parameters.kind === 'translate') {
    return {
      mode: 'target',
      appLanguage,
      targetLanguage: parameters.targetLanguage,
    }
  }
  if (action === 'explain' || action === 'summarize' || action === 'ask') {
    return { mode: 'app', appLanguage }
  }
  return { mode: 'source', appLanguage }
}

export class ActionService {
  private active: ActiveActionSurface | null = null
  private operation: ActiveOperation | null = null
  private prepared: PreparedAction | null = null
  private resultSession: ResultSession | null = null
  private errorRecovery: ErrorRecovery | null = null
  private nativeCaptureRequest: NativeCaptureRequest | null = null
  private readonly disposeNavigation: () => void

  constructor(
    private readonly context: ActionContextPort,
    private readonly settings: AssistantSettings,
    private readonly surfaces: ActionSurfacePort,
    private readonly executor: AssistantExecutor,
  ) {
    this.disposeNavigation = surfaces.onNavigationRequested((requested) => {
      this.handleNavigation(requested)
    })
  }

  showMenu(interaction: InteractionSession, groups: ActionGroup[]): void {
    this.clearSession()
    const context = interaction.context
    const settings = this.settings.getSnapshot()
    const selectedAction = groups[0]?.actions[0]
    if (!selectedAction) {
      interaction.release()
      throw new Error('Cannot show an action menu without actions.')
    }
    this.present(
      {
        surfaceId: randomUUID(),
        kind: 'menu',
        language: settings.language,
        appName: context.appName,
        contextHint: context.kind === 'browser-page' ? 'browser-extension' : null,
        groups,
        selectedAction,
        actionShortcuts: Object.fromEntries(
          groups
            .flatMap((group) => group.actions)
            .map((action) => [action, settings.shortcuts[actionShortcutIdByAction[action]]]),
        ),
      },
      context.anchor,
      context.kind === 'native-application' ? context.inspection : null,
      interaction,
    )
  }

  showError(errorCode: string, anchor: PhysicalRect): void {
    this.clearSession()
    this.present(
      {
        surfaceId: randomUUID(),
        kind: 'error',
        language: this.settings.getSnapshot().language,
        errorCode,
        action: null,
        canRetry: false,
        canGoBack: false,
      },
      anchor,
      null,
    )
  }

  dismissCurrent(): Promise<void> {
    this.clearSession()
    return this.surfaces.dismissCurrent()
  }

  async runAction(input: SurfaceActionInput): Promise<void> {
    const current = this.active
    if (
      !current ||
      current.state.surfaceId !== input.surfaceId ||
      current.state.kind !== 'menu' ||
      !current.interaction ||
      !current.state.groups.some((group) => group.actions.includes(input.action))
    ) {
      return
    }

    const menu = current.state
    const interaction = current.interaction
    if (interaction.kind === 'browser-page') {
      const anchor = current.anchor
      this.prepared = {
        kind: 'browser-page',
        action: input.action,
        anchor,
        workArea: interaction.context.workArea,
        menu,
        parameters: initialParameters(input.action),
        original: '',
        behavior: 'preview',
        canApply: false,
        modelContext: null,
        snapshotSource: null,
        interaction,
        applyErrorCode: null,
      }
      if (needsParameters(input.action)) {
        await this.dismissForTransition(current, true)
        this.present(
          {
            surfaceId: randomUUID(),
            kind: 'parameters',
            language: menu.language,
            action: input.action,
            parameterKind: parameterKindByAction[input.action],
            initialValue: input.action === 'translate' ? menu.language : '',
          },
          anchor,
          null,
          interaction,
        )
        return
      }
      await this.dismissForTransition(current, true)
      const loading = this.presentLoading(input.action, anchor, null, interaction)
      if (loading) {
        await this.captureBrowserContext(loading, interaction)
      }
      return
    }
    const inspection = interaction.context.inspection
    const anchor = current.anchor
    const request = { action: input.action, menu, anchor, inspection }
    this.nativeCaptureRequest = request
    await this.dismissForTransition(current)
    const loading = this.presentLoading(input.action, anchor, inspection)
    if (!loading) {
      return
    }
    await this.captureNativeAction(loading, request)
  }

  async submitParameters(input: SurfaceParametersInput): Promise<void> {
    const current = this.active
    const prepared = this.prepared
    if (
      !current ||
      current.state.kind !== 'parameters' ||
      current.state.surfaceId !== input.surfaceId ||
      !prepared ||
      prepared.action !== current.state.action ||
      !this.parametersMatch(prepared.action, input.parameters)
    ) {
      return
    }
    prepared.parameters = input.parameters
    if (prepared.kind === 'browser-page') {
      const interaction = current.interaction
      if (!interaction || interaction.kind !== 'browser-page') {
        return
      }
      await this.dismissForTransition(current, true)
      const loading = this.presentLoading(prepared.action, prepared.anchor, null, interaction)
      if (loading) {
        await this.captureBrowserContext(loading, interaction)
      }
      return
    }
    await this.dismissForTransition(current)
    if (prepared.capture.contextToken) {
      try {
        const restored = await this.context.restoreContext(prepared.capture.contextToken)
        if (!restored.ok) {
          console.error(`Could not restore captured context: ${restored.error.debugMessage}`)
        }
      } catch (error) {
        console.error('Could not restore captured context.', error)
      }
    }
    const loading = this.presentLoading(prepared.action, prepared.anchor, prepared.inspection)
    if (loading) {
      await this.executePrepared(loading)
    }
  }

  async back(input: { surfaceId: string }): Promise<void> {
    const current = this.active
    const prepared = this.prepared
    if (
      current?.state.kind === 'error' &&
      current.state.surfaceId === input.surfaceId &&
      current.state.canGoBack &&
      prepared
    ) {
      await this.backFromError(current, prepared)
      return
    }
    if (
      !current ||
      current.state.kind !== 'parameters' ||
      current.state.surfaceId !== input.surfaceId ||
      !prepared
    ) {
      return
    }

    if (prepared.kind === 'browser-page') {
      const interaction = current.interaction
      if (!interaction || interaction.kind !== 'browser-page') {
        return
      }
      await this.dismissForTransition(current, true)
      this.prepared = null
      this.resultSession = null
      this.present(
        { ...prepared.menu, surfaceId: randomUUID() },
        prepared.anchor,
        null,
        interaction,
      )
      return
    }

    await this.dismissForTransition(current)
    const token = prepared.capture.contextToken
    if (token) {
      try {
        const restored = await this.context.restoreContext(token)
        if (!restored.ok) {
          console.error(`Could not restore captured context: ${restored.error.debugMessage}`)
        }
      } catch (error) {
        console.error('Could not restore captured context.', error)
      }
      try {
        await this.context.releaseContext(token)
      } catch (error) {
        console.error('Could not release assistant context.', error)
      }
    }
    this.prepared = null
    this.resultSession = null
    this.errorRecovery = null
    this.nativeCaptureRequest = null
    this.present(
      { ...prepared.menu, surfaceId: randomUUID() },
      prepared.anchor,
      prepared.inspection,
    )
  }

  async handleResult(input: SurfaceResultCommandInput): Promise<void> {
    const current = this.active
    if (
      current?.state.kind === 'error' &&
      current.state.surfaceId === input.surfaceId &&
      input.command === 'retry'
    ) {
      await this.retryError(current)
      return
    }
    const session = this.resultSession
    if (
      !current ||
      current.state.kind !== 'result' ||
      current.state.surfaceId !== input.surfaceId ||
      !session
    ) {
      return
    }
    if (current.state.isApplying || (current.state.isGenerating && input.command !== 'reject')) {
      return
    }
    switch (input.command) {
      case 'copy':
        if (session.result.length === 0) {
          return
        }
        clipboard.writeText(session.result)
        return
      case 'copyAndClose':
        if (session.result.length === 0) {
          return
        }
        clipboard.writeText(session.result)
        await this.dismissFinal(current)
        return
      case 'reject':
        await this.dismissFinal(current)
        return
      case 'retry': {
        const interaction =
          session.prepared.kind === 'browser-page' ? session.prepared.interaction : null
        await this.dismissForTransition(current, interaction !== null)
        const loading = this.presentLoading(
          session.prepared.action,
          session.prepared.anchor,
          session.prepared.kind === 'native-application' ? session.prepared.inspection : null,
          interaction,
          session.prepared.workArea,
        )
        if (loading) {
          await this.executePrepared(loading)
        }
        return
      }
      case 'accept':
        if (session.prepared.behavior === 'preview') {
          clipboard.writeText(session.result)
          await this.dismissFinal(current)
          return
        }
        if (!current.state.canApply) {
          return
        }
        if (session.prepared.kind === 'browser-page') {
          await this.applyBrowserResult(current, session)
          return
        }
        if (!session.prepared.capture.contextToken) {
          return
        }
        await this.applyResult(current, session)
    }
  }

  dispose(): void {
    this.disposeNavigation()
    this.clearSession()
    this.active?.disposeInvalidated?.()
    this.active?.interaction?.release()
    this.active = null
  }

  private async retryError(current: ActiveActionSurface): Promise<void> {
    const prepared = this.prepared
    const recovery = this.errorRecovery
    if (current.state.kind !== 'error' || !current.state.canRetry || !recovery) {
      return
    }

    if (recovery === 'nativeCapture') {
      const request = this.nativeCaptureRequest
      if (!request) {
        return
      }
      await this.dismissForTransition(current)
      this.errorRecovery = null
      const loading = this.presentLoading(
        request.action,
        request.anchor,
        request.inspection,
        null,
        request.inspection.display.workArea,
      )
      if (loading) {
        await this.captureNativeAction(loading, request)
      }
      return
    }
    if (!prepared) {
      return
    }

    const interaction = prepared.kind === 'browser-page' ? prepared.interaction : null
    if (prepared.kind === 'browser-page' && !interaction) {
      return
    }
    await this.dismissForTransition(current, interaction !== null)
    this.errorRecovery = null
    const loading = this.presentLoading(
      prepared.action,
      prepared.anchor,
      prepared.kind === 'native-application' ? prepared.inspection : null,
      interaction,
      prepared.workArea,
    )
    if (!loading) {
      return
    }
    if (recovery === 'browserCapture') {
      await this.captureBrowserContext(loading, interaction!)
      return
    }
    await this.executePrepared(loading)
  }

  private async backFromError(
    current: ActiveActionSurface,
    prepared: PreparedAction,
  ): Promise<void> {
    const interaction = prepared.kind === 'browser-page' ? prepared.interaction : null
    if (prepared.kind === 'browser-page' && !interaction) {
      return
    }
    await this.dismissForTransition(current, interaction !== null)
    this.errorRecovery = null
    this.resultSession = null

    if (needsParameters(prepared.action)) {
      this.present(
        {
          surfaceId: randomUUID(),
          kind: 'parameters',
          language: this.settings.getSnapshot().language,
          action: prepared.action,
          parameterKind: parameterKindByAction[prepared.action],
          initialValue: parameterValue(prepared.parameters),
        },
        prepared.anchor,
        prepared.kind === 'native-application' ? prepared.inspection : null,
        interaction,
        prepared.workArea,
      )
      return
    }

    if (!interaction) {
      return
    }
    this.prepared = null
    this.present(
      { ...prepared.menu, surfaceId: randomUUID() },
      prepared.anchor,
      null,
      interaction,
      prepared.workArea,
    )
  }

  private parametersMatch(action: AssistantAction, parameters: AssistantActionParameters): boolean {
    if (action === 'translate') {
      return parameters.kind === 'translate' && parameters.targetLanguage.trim().length > 0
    }
    if (action === 'ask') {
      return parameters.kind === 'ask' && parameters.question.trim().length > 0
    }
    if (action === 'draft') {
      return parameters.kind === 'draft' && parameters.instruction.trim().length > 0
    }
    return parameters.kind === 'none'
  }

  private async captureNativeAction(
    loading: ActiveActionSurface,
    request: NativeCaptureRequest,
  ): Promise<void> {
    const operation = this.startOperation(
      loading.state.kind === 'loading' ? loading.state.operationId : randomUUID(),
    )
    let capture: RichContextCapture | null = null
    let errorCode: string | null = null
    try {
      const result = await this.context.captureRich(request.inspection.activationId)
      if (result.ok) {
        capture = result.capture
      } else {
        console.error(`[rich context capture] ${result.error.code}: ${result.error.debugMessage}`)
        errorCode = result.error.code
      }
    } catch (error) {
      console.error('Could not capture rich assistant context.', error)
      errorCode = 'automationFailed'
    }

    if (!this.isCurrent(operation, loading)) {
      this.releaseCapture(capture)
      return
    }
    if (
      !capture ||
      !isSameContextTarget(request.inspection, capture.target) ||
      !hasRequiredActionContent(request.action, request.inspection, capture)
    ) {
      this.releaseCapture(capture)
      await this.finishWithError(loading, errorCode ?? 'contextChanged', 'nativeCapture')
      return
    }

    this.operation = null
    this.nativeCaptureRequest = null
    const behavior = resultBehavior(request.action, capture)
    const truncated =
      behavior === 'replaceSelection' ? capture.selection.truncated : capture.input.truncated
    const hasSingleWritableSelection =
      behavior !== 'replaceSelection' || capture.selection.ranges.length === 1
    const supportsSafeTextEdit =
      behavior === 'preview' || capture.safeTextEditOperations.includes(behavior)
    this.prepared = {
      kind: 'native-application',
      action: request.action,
      capture,
      anchor: request.anchor,
      workArea: request.inspection.display.workArea,
      inspection: request.inspection,
      menu: request.menu,
      parameters: initialParameters(request.action),
      original: originalText(capture),
      behavior,
      canApply:
        behavior !== 'preview' &&
        Boolean(capture.contextToken) &&
        !truncated &&
        hasSingleWritableSelection &&
        supportsSafeTextEdit,
      modelContext: projectNativeContext(capture),
      applyErrorCode: behavior !== 'preview' && !supportsSafeTextEdit ? 'editUnsupported' : null,
    }

    if (needsParameters(request.action)) {
      await this.dismissForTransition(loading)
      this.present(
        {
          surfaceId: randomUUID(),
          kind: 'parameters',
          language: loading.state.language,
          action: request.action,
          parameterKind: parameterKindByAction[request.action],
          initialValue: request.action === 'translate' ? loading.state.language : '',
        },
        request.anchor,
        request.inspection,
      )
      return
    }

    await this.executePrepared(loading)
  }

  private async captureBrowserContext(
    loading: ActiveActionSurface,
    interaction: BrowserInteractionSession,
  ): Promise<void> {
    if (loading.state.kind !== 'loading') {
      return
    }
    const operation = this.startOperation(loading.state.operationId)
    try {
      const capture = await interaction.captureContext()
      if (!this.isCurrent(operation, loading)) {
        return
      }
      const prepared = this.prepared
      if (!prepared || prepared.kind !== 'browser-page') {
        return
      }
      const modelContext = projectBrowserContext(capture.context)
      prepared.modelContext = modelContext
      prepared.snapshotSource = capture.source
      prepared.behavior = browserResultBehavior(prepared.action, modelContext)
      prepared.original = browserOriginalText(modelContext)
      if (prepared.behavior === 'preview') {
        prepared.interaction = null
      } else {
        const edit = await interaction.prepareEdit(prepared.behavior)
        if (!this.isCurrent(operation, loading)) {
          return
        }
        prepared.canApply = edit.ok
        if (!edit.ok) {
          prepared.applyErrorCode = browserEditError(edit.error.code)
          prepared.interaction = null
        }
      }
      this.operation = null
      await this.executePrepared(loading)
    } catch (error) {
      if (operation.abortController.signal.aborted || !this.isCurrent(operation, loading)) {
        return
      }
      console.error('Could not capture browser page context.', error)
      await this.finishWithError(loading, 'browserExtensionCaptureFailed', 'browserCapture')
    }
  }

  private async executePrepared(loading: ActiveActionSurface): Promise<void> {
    const prepared = this.prepared
    if (!prepared || !prepared.modelContext || loading.state.kind !== 'loading') {
      return
    }
    const operation = this.startOperation(loading.state.operationId)
    let events: AsyncIterable<GenerationEvent>
    try {
      const snapshot = this.settings.getSnapshot()
      events = this.executor.executeAction(
        {
          action: prepared.action,
          parameters: prepared.parameters,
          context: prepared.modelContext,
          profile: snapshot.profile,
          language: languagePolicy(prepared.action, prepared.parameters, snapshot.language),
          target: modelTarget(prepared),
          ...(prepared.kind === 'browser-page' && prepared.snapshotSource
            ? { snapshotSource: prepared.snapshotSource }
            : {}),
        },
        operation.abortController.signal,
      )
    } catch (error) {
      if (operation.abortController.signal.aborted) {
        return
      }
      console.error('Could not execute the assistant action.', error)
      await this.finishWithError(
        loading,
        error instanceof AssistantExecutionError ? error.code : 'actionFailed',
        'execute',
      )
      return
    }

    if (!this.isCurrent(operation, loading)) {
      return
    }
    const generatingState = { ...loading.state, phase: 'generating' as const }
    loading.state = generatingState
    loading.lease.update(generatingState)
    const preserveInteraction = prepared.kind === 'browser-page' && prepared.interaction !== null
    this.resultSession = { prepared, result: '' }
    let resultSurface: ActiveActionSurface | null = null

    let finishReason: GenerationFinishReason | undefined
    try {
      for await (const event of events) {
        if (!this.isCurrentStream(operation, loading, resultSurface)) {
          return
        }
        if (event.type === 'finish') {
          finishReason = event.reason
          continue
        }
        const session = this.resultSession
        if (!session || session.prepared !== prepared) {
          return
        }
        session.result += event.text
        if (!resultSurface) {
          if (session.result.trim().length === 0) {
            continue
          }
          await this.dismissForTransition(loading, preserveInteraction)
          if (operation.abortController.signal.aborted || this.operation !== operation) {
            return
          }
          resultSurface = this.presentResult(
            prepared,
            session.result,
            null,
            undefined,
            true,
            prepared.canApply,
          )
          if (!resultSurface) {
            return
          }
          continue
        }
        this.presentResult(prepared, session.result, null, resultSurface, true, prepared.canApply)
      }
    } catch (error) {
      if (
        operation.abortController.signal.aborted ||
        !this.isCurrentStream(operation, loading, resultSurface)
      ) {
        return
      }
      console.error('Could not stream the assistant action.', error)
      if (!resultSurface) {
        await this.finishWithError(loading, 'actionFailed', 'execute')
        return
      }
      this.operation = null
      this.presentResult(
        prepared,
        this.resultSession?.result ?? '',
        'actionFailed',
        resultSurface,
        false,
        false,
      )
      return
    }

    if (!this.isCurrentStream(operation, loading, resultSurface)) {
      return
    }
    this.operation = null
    if (finishReason === 'cancelled') {
      await this.dismissFinal(resultSurface ?? loading)
      return
    }
    const result = this.resultSession?.result ?? ''
    const generationError =
      finishReason === 'length'
        ? 'outputLimitReached'
        : finishReason === undefined
          ? 'generationFailed'
          : result.trim().length === 0
            ? 'emptyResponse'
            : null
    if (!resultSurface) {
      await this.finishWithError(loading, generationError ?? 'emptyResponse', 'execute')
      return
    }
    this.presentResult(
      prepared,
      result,
      generationError ?? prepared.applyErrorCode,
      resultSurface,
      false,
      generationError === null && prepared.canApply,
    )
  }

  private async applyResult(current: ActiveActionSurface, session: ResultSession): Promise<void> {
    if (current.state.kind !== 'result' || session.prepared.kind !== 'native-application') {
      return
    }
    const token = session.prepared.capture.contextToken
    if (!token) {
      return
    }
    const applying = {
      ...current.state,
      isApplying: true,
      errorCode: null,
    }
    current.state = applying
    if (!current.lease.update(applying)) {
      return
    }
    let result
    try {
      result = await this.context.applyTextEdit(
        token,
        session.prepared.behavior as 'replaceSelection' | 'replaceInput' | 'insertAtCaret',
        session.result,
      )
    } catch (error) {
      console.error('Could not apply the assistant result.', error)
      result = {
        ok: false as const,
        error: { code: 'textEditFailed', debugMessage: String(error) },
      }
    }
    if (this.active !== current) {
      return
    }
    if (result.ok) {
      await this.dismissFinal(current)
      return
    }
    console.error(`Could not apply assistant result: ${result.error.debugMessage}`)
    session.prepared.canApply = false
    session.prepared.applyErrorCode = result.error.code
    this.presentResult(session.prepared, session.result, session.prepared.applyErrorCode, current)
  }

  private async applyBrowserResult(
    current: ActiveActionSurface,
    session: ResultSession,
  ): Promise<void> {
    if (
      current.state.kind !== 'result' ||
      session.prepared.kind !== 'browser-page' ||
      !session.prepared.interaction
    ) {
      return
    }
    const applying = {
      ...current.state,
      isApplying: true,
      errorCode: null,
    }
    current.state = applying
    if (!current.lease.update(applying)) {
      return
    }
    let result
    try {
      result = await session.prepared.interaction.applyTextEdit(session.result)
    } catch (error) {
      console.error('Could not apply the browser assistant result.', error)
      result = {
        ok: false as const,
        error: {
          code: 'failed' as const,
          message: String(error),
        },
      }
    }
    if (this.active !== current) {
      return
    }
    if (result.ok) {
      await this.dismissFinal(current)
      return
    }
    console.error(`Could not apply browser assistant result: ${result.error.message}`)
    session.prepared.applyErrorCode = browserEditError(result.error.code)
    if (['target-invalid', 'unsupported', 'failed'].includes(result.error.code)) {
      session.prepared.canApply = false
    }
    this.presentResult(session.prepared, session.result, session.prepared.applyErrorCode, current)
  }

  private presentResult(
    prepared: PreparedAction,
    result: string,
    errorCode: string | null,
    existing?: ActiveActionSurface,
    isGenerating = false,
    canApply = prepared.canApply,
  ): ActiveActionSurface | null {
    const settings = this.settings.getSnapshot()
    const warningLimit = settings.assistant.writing.longTextWarningLimit
    const state: ResultSurfaceViewState = {
      surfaceId: existing?.state.surfaceId ?? randomUUID(),
      kind: 'result',
      language: settings.language,
      action: prepared.action,
      parameters: prepared.parameters,
      result,
      original: prepared.original,
      behavior: prepared.behavior,
      canApply,
      longTextWarning:
        prepared.behavior !== 'preview' &&
        warningLimit !== null &&
        textLength(result) > warningLimit,
      isGenerating,
      isApplying: false,
      errorCode,
    }
    if (existing) {
      existing.state = state
      existing.lease.update(state)
      return existing
    }
    return this.present(
      state,
      prepared.anchor,
      prepared.kind === 'native-application' ? prepared.inspection : null,
      prepared.kind === 'browser-page' ? prepared.interaction : null,
      prepared.workArea,
    )
  }

  private presentLoading(
    action: AssistantAction,
    anchor: PhysicalRect,
    inspection: ContextInspection | null,
    interaction: InteractionSession | null = null,
    workArea: PhysicalRect | null = null,
  ): ActiveActionSurface | null {
    const operationId = randomUUID()
    return this.present(
      {
        surfaceId: randomUUID(),
        kind: 'loading',
        language: this.settings.getSnapshot().language,
        operationId,
        action,
        phase: 'preparing',
      },
      anchor,
      inspection,
      interaction,
      workArea,
    )
  }

  private present(
    state: ActiveActionSurface['state'],
    anchor: PhysicalRect,
    inspection: ContextInspection | null,
    interaction: InteractionSession | null = null,
    explicitWorkArea: PhysicalRect | null = null,
  ): ActiveActionSurface | null {
    const lease = this.surfaces.acquire('action', state.surfaceId, () => {
      const current = this.active
      if (current?.state.surfaceId === state.surfaceId) {
        this.active = null
        current.disposeInvalidated?.()
        current.interaction?.release()
        this.clearSession()
      }
    })
    if (!lease) {
      interaction?.release()
      this.clearSession()
      return null
    }
    const workArea =
      explicitWorkArea ?? interaction?.context.workArea ?? inspection?.display.workArea ?? null
    const active: ActiveActionSurface = {
      lease,
      state,
      anchor,
      inspection,
      interaction,
      disposeInvalidated: null,
      workArea,
    }
    this.active = active
    active.disposeInvalidated =
      interaction?.onInvalidated(() => {
        if (this.active === active) {
          void this.dismissCurrent()
        }
      }) ?? null
    void lease
      .present(state, anchor, workArea ?? undefined)
      .then((presented) => {
        if (!presented && this.active === active) {
          this.active = null
          active.disposeInvalidated?.()
          interaction?.release()
          this.clearSession()
        }
      })
      .catch((error) => {
        console.error('Could not present the assistant action surface.', error)
        if (this.active === active) {
          this.active = null
          active.disposeInvalidated?.()
          interaction?.release()
          this.clearSession()
        }
      })
    return active
  }

  private async dismissForTransition(
    surface: ActiveActionSurface,
    preserveInteraction = false,
  ): Promise<void> {
    if (this.active === surface) {
      this.active = null
    }
    surface.disposeInvalidated?.()
    surface.disposeInvalidated = null
    await surface.lease.dismiss()
    if (preserveInteraction) {
      surface.interaction = null
      return
    }
    surface.interaction?.release()
    surface.interaction = null
  }

  private async dismissFinal(surface: ActiveActionSurface): Promise<void> {
    if (this.active === surface) {
      this.active = null
    }
    surface.disposeInvalidated?.()
    surface.disposeInvalidated = null
    await surface.lease.dismiss()
    surface.interaction?.release()
    surface.interaction = null
    this.clearSession()
  }

  private startOperation(operationId: string): ActiveOperation {
    this.cancelOperation()
    const operation = { operationId, abortController: new AbortController() }
    this.operation = operation
    return operation
  }

  private isCurrent(operation: ActiveOperation, surface: ActiveActionSurface): boolean {
    return (
      this.operation === operation &&
      this.active === surface &&
      surface.state.kind === 'loading' &&
      surface.state.operationId === operation.operationId
    )
  }

  private isCurrentStream(
    operation: ActiveOperation,
    loading: ActiveActionSurface,
    result: ActiveActionSurface | null,
  ): boolean {
    const surface = result ?? loading
    return (
      this.operation === operation &&
      this.active === surface &&
      (result
        ? surface.state.kind === 'result' && surface.state.isGenerating
        : surface.state.kind === 'loading')
    )
  }

  private async finishWithError(
    loading: ActiveActionSurface,
    errorCode: string,
    recovery: ErrorRecovery | null = null,
  ): Promise<void> {
    this.operation = null
    const prepared = recovery ? this.prepared : null
    const nativeRequest = recovery === 'nativeCapture' ? this.nativeCaptureRequest : null
    const interaction = prepared?.kind === 'browser-page' ? prepared.interaction : null
    const recoverable = Boolean(
      nativeRequest ||
      (recovery && prepared && (prepared.kind === 'native-application' || interaction !== null)),
    )
    await this.dismissForTransition(loading, recoverable && interaction !== null)
    if (!recoverable) {
      this.clearSession()
    } else {
      this.resultSession = null
      this.errorRecovery = recovery
    }
    this.present(
      {
        surfaceId: randomUUID(),
        kind: 'error',
        language: this.settings.getSnapshot().language,
        errorCode,
        action: prepared?.action ?? nativeRequest?.action ?? null,
        canRetry: recoverable,
        canGoBack:
          recoverable &&
          Boolean(
            prepared && (needsParameters(prepared.action) || prepared.kind === 'browser-page'),
          ),
      },
      loading.anchor,
      prepared?.kind === 'native-application'
        ? prepared.inspection
        : (nativeRequest?.inspection ?? null),
      recoverable ? interaction : null,
      loading.workArea,
    )
  }

  private handleNavigation(requested: SurfaceNavigationRequested): void {
    const current = this.active
    if (!current || current.state.surfaceId !== requested.surfaceId) {
      return
    }
    if (current.state.kind === 'result') {
      if (current.state.isGenerating) {
        return
      }
      if (current.state.result.length === 0) {
        return
      }
      if (requested.command === 'copyAndClose') {
        void this.handleResult({
          surfaceId: requested.surfaceId,
          command: 'copyAndClose',
        })
        return
      }
      if (requested.command === 'next' || requested.command === 'activate') {
        void this.handleResult({
          surfaceId: requested.surfaceId,
          command:
            current.state.behavior === 'preview' || !current.state.canApply
              ? 'copyAndClose'
              : 'accept',
        })
      }
      return
    }
    if (current.state.kind !== 'menu') {
      return
    }

    const actions = current.state.groups.flatMap((group) => group.actions)
    if (requested.command === 'activate') {
      void this.runAction({
        surfaceId: requested.surfaceId,
        action: current.state.selectedAction,
      })
      return
    }
    if (requested.command === 'action') {
      if (actions.includes(requested.action)) {
        void this.runAction({ surfaceId: requested.surfaceId, action: requested.action })
      }
      return
    }
    if (requested.command === 'copyAndClose') {
      return
    }
    const currentIndex = Math.max(0, actions.indexOf(current.state.selectedAction))
    const nextIndex = (() => {
      switch (requested.command) {
        case 'previous':
          return (currentIndex - 1 + actions.length) % actions.length
        case 'next':
          return (currentIndex + 1) % actions.length
        case 'first':
          return 0
        case 'last':
          return actions.length - 1
      }
    })()
    const selectedAction = actions[nextIndex]
    if (selectedAction && selectedAction !== current.state.selectedAction) {
      const state = { ...current.state, selectedAction }
      current.state = state
      current.lease.update(state)
    }
  }

  private cancelOperation(): void {
    if (this.operation) {
      this.operation.abortController.abort(new Error('The assistant action was cancelled.'))
      this.operation = null
    }
  }

  private clearSession(): void {
    this.cancelOperation()
    const token =
      this.prepared?.kind === 'native-application' ? this.prepared.capture.contextToken : null
    const browserInteraction =
      this.prepared?.kind === 'browser-page' ? this.prepared.interaction : null
    this.prepared = null
    this.resultSession = null
    this.errorRecovery = null
    this.nativeCaptureRequest = null
    browserInteraction?.release()
    if (token) {
      void this.context.releaseContext(token).catch((error) => {
        console.error('Could not release assistant context.', error)
      })
    }
  }

  private releaseCapture(capture: RichContextCapture | null): void {
    const token = capture?.contextToken
    if (token) {
      void this.context.releaseContext(token).catch((error) => {
        console.error('Could not release assistant context.', error)
      })
    }
  }
}
