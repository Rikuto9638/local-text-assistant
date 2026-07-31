import {
  browserContextInspectContentResultSchema,
  browserContextInspectMessageType,
  type BrowserContextInspectParams,
  type BrowserContextInspectResult,
} from '@local-text-assistant/protocols/providers/browser'

type Frame = {
  frameId: number
  parentFrameId: number
  documentId: string
  documentLifecycle: string
}

function getAllFrames(tabId: number): Promise<Frame[] | null> {
  return new Promise((resolve) => browser.webNavigation.getAllFrames({ tabId }, resolve))
}

function frameChain(target: Frame, frames: readonly Frame[]): Frame[] | null {
  const framesById = new Map(frames.map((frame) => [frame.frameId, frame]))
  const chain = [target]
  let current = target
  while (current.parentFrameId >= 0) {
    const parent = framesById.get(current.parentFrameId)
    if (!parent || chain.some((frame) => frame.frameId === parent.frameId)) {
      return null
    }
    chain.push(parent)
    current = parent
  }
  return current.frameId === 0 ? chain.reverse() : null
}

export async function inspectContext(
  params: BrowserContextInspectParams,
  sessionId: string,
): Promise<BrowserContextInspectResult> {
  const windows = await browser.windows.getAll({ populate: true, windowTypes: ['normal'] })
  const focused = windows.filter((window) => window.focused)
  if (focused.length !== 1) {
    throw new Error('A unique focused browser window is no longer available.')
  }
  const tabs = (focused[0]!.tabs ?? []).filter((tab) => tab.active)
  if (tabs.length !== 1 || tabs[0]!.id !== params.target.tabId) {
    throw new Error('The active browser tab changed.')
  }
  const tab = tabs[0]!
  const frames = (await getAllFrames(params.target.tabId))?.filter(
    (frame) => frame.documentLifecycle === 'active',
  )
  const target = frames?.find(
    (frame) =>
      frame.frameId === params.target.frameId &&
      frame.documentId === params.target.documentId &&
      params.target.revision === frame.documentId,
  )
  const chain = target && frames ? frameChain(target, frames) : null
  if (!chain) {
    throw new Error('The browser document changed.')
  }

  const replies = await Promise.all(
    chain.map(async (frame) => {
      const input = await browser.tabs.sendMessage(
        params.target.tabId,
        {
          type: browserContextInspectMessageType,
          activationId: params.activationId,
          documentId: frame.documentId,
          includeInteraction: frame === target,
        },
        { frameId: frame.frameId, documentId: frame.documentId },
      )
      const parsed = browserContextInspectContentResultSchema.safeParse(input)
      if (
        !parsed.success ||
        parsed.data.activationId !== params.activationId ||
        parsed.data.documentId !== frame.documentId ||
        (frame === target && parsed.data.revision !== params.target.revision) ||
        !parsed.data.visible ||
        !parsed.data.focused
      ) {
        throw new Error('The browser frame no longer owns the interaction target.')
      }
      return { frame, result: parsed.data }
    }),
  )
  if (
    replies.some(
      ({ frame, result }) =>
        frame !== target && (!result.focusedChildFrame || result.interaction !== null),
    ) ||
    replies.at(-1)?.result.interaction === null
  ) {
    throw new Error('The focused browser frame chain is incomplete.')
  }

  const currentWindows = await browser.windows.getAll({ populate: true, windowTypes: ['normal'] })
  const currentTabs = currentWindows
    .filter((window) => window.focused)
    .flatMap((window) => window.tabs ?? [])
    .filter((currentTab) => currentTab.active)
  const currentFrames = (await getAllFrames(params.target.tabId))?.filter(
    (frame) => frame.documentLifecycle === 'active',
  )
  if (
    currentTabs.length !== 1 ||
    currentTabs[0]!.id !== params.target.tabId ||
    !currentFrames ||
    chain.some(
      (frame) =>
        !currentFrames.some(
          (current) =>
            current.frameId === frame.frameId &&
            current.parentFrameId === frame.parentFrameId &&
            current.documentId === frame.documentId,
        ),
    )
  ) {
    throw new Error('The browser target changed during inspection.')
  }

  return {
    activationId: params.activationId,
    sessionId,
    target: params.target,
    title: tab.title ?? '',
    frames: replies.map(({ frame, result }) => ({
      documentId: frame.documentId,
      revision: result.revision,
      frameId: frame.frameId,
      parentFrameId: frame.parentFrameId,
      viewport: result.viewport,
      focusedChildFrame: result.focusedChildFrame,
    })),
    interaction: replies.at(-1)!.result.interaction!,
  }
}
