import {
  browserPageProbeContentResultSchema,
  browserPageProbeMessageType,
  type BrowserFamily,
  type BrowserPageProbeContentResult,
  type BrowserPageProbeParams,
  type BrowserPageProbeResult,
  type BrowserScreenRect,
} from '@local-text-assistant/protocols/providers/browser'

type Frame = {
  frameId: number
  parentFrameId: number
  documentId: string
  documentLifecycle: string
}

async function snapshotId(
  frames: readonly Frame[],
  replies: ReadonlyMap<number, BrowserPageProbeContentResult>,
): Promise<string> {
  const state = [...frames]
    .sort((left, right) => left.frameId - right.frameId)
    .map((frame) => ({
      frameId: frame.frameId,
      parentFrameId: frame.parentFrameId,
      documentId: frame.documentId,
      revision: replies.get(frame.frameId)?.revision ?? null,
    }))
  const bytes = new TextEncoder().encode(JSON.stringify(state))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('')
}

function windowBounds(window: Browser.windows.Window): BrowserScreenRect | null {
  const { left, top, width, height } = window
  return left === undefined ||
    top === undefined ||
    width === undefined ||
    height === undefined ||
    width <= 0 ||
    height <= 0
    ? null
    : { x: left, y: top, width, height }
}

function frameDepth(frame: Frame, framesById: ReadonlyMap<number, Frame>): number {
  let depth = 0
  let current = frame
  const visited = new Set<number>()
  while (current.parentFrameId >= 0 && !visited.has(current.frameId)) {
    visited.add(current.frameId)
    const parent = framesById.get(current.parentFrameId)
    if (!parent) {
      break
    }
    depth += 1
    current = parent
  }
  return depth
}

async function queryFrame(
  tabId: number,
  frame: Frame,
  params: BrowserPageProbeParams,
): Promise<{ frame: Frame; result: BrowserPageProbeContentResult } | null> {
  try {
    const input = await browser.tabs.sendMessage(
      tabId,
      {
        type: browserPageProbeMessageType,
        activationId: params.activationId,
        nonce: params.nonce,
        documentId: frame.documentId,
      },
      { frameId: frame.frameId, documentId: frame.documentId },
    )
    const result = browserPageProbeContentResultSchema.safeParse(input)
    return result.success &&
      result.data.activationId === params.activationId &&
      result.data.nonce === params.nonce
      ? { frame, result: result.data }
      : null
  } catch {
    return null
  }
}

export async function probeActivePage(
  params: BrowserPageProbeParams,
  sessionId: string,
  browserFamily: BrowserFamily,
): Promise<BrowserPageProbeResult> {
  const notOwned = {
    owned: false,
    activationId: params.activationId,
    nonce: params.nonce,
    sessionId,
  } satisfies BrowserPageProbeResult

  if (params.browserFamily !== browserFamily) {
    return notOwned
  }

  const windows = await browser.windows.getAll({
    populate: true,
    windowTypes: ['normal'],
  })
  const focusedWindows = windows.filter((window) => window.focused)
  if (focusedWindows.length !== 1) {
    return notOwned
  }

  const focusedWindow = focusedWindows[0]!
  const bounds = windowBounds(focusedWindow)
  const activeTabs = (focusedWindow.tabs ?? []).filter((tab) => tab.active)
  if (bounds === null || activeTabs.length !== 1) {
    return notOwned
  }

  const tab = activeTabs[0]!
  if (tab.id === undefined || tab.windowId !== focusedWindow.id) {
    return notOwned
  }

  const frames = await new Promise<Frame[] | null>((resolve) => {
    browser.webNavigation.getAllFrames({ tabId: tab.id! }, resolve)
  })
  if (!frames) {
    return notOwned
  }
  const activeFrames = frames.filter((frame) => frame.documentLifecycle === 'active')
  const framesById = new Map(activeFrames.map((frame) => [frame.frameId, frame]))
  const replies = (
    await Promise.all(activeFrames.map((frame) => queryFrame(tab.id!, frame, params)))
  ).filter((reply) => reply !== null)
  const repliesByFrame = new Map(replies.map(({ frame, result }) => [frame.frameId, result]))
  const top = replies.find(({ frame }) => frame.frameId === 0)
  if (!top?.result.visible || !top.result.focused) {
    return notOwned
  }

  const target = replies
    .filter(({ result }) => result.visible && result.focused && result.focusedElement)
    .sort(
      (left, right) =>
        frameDepth(right.frame, framesById) - frameDepth(left.frame, framesById) ||
        left.frame.frameId - right.frame.frameId,
    )[0]
  if (!target) {
    return notOwned
  }

  return {
    owned: true,
    activationId: params.activationId,
    nonce: params.nonce,
    sessionId,
    browser: {
      family: browserFamily,
      windowId: focusedWindow.id!,
      focused: true,
      bounds,
    },
    tab: {
      id: tab.id,
      windowId: tab.windowId,
      active: true,
      title: tab.title ?? '',
    },
    topDocument: {
      documentId: top.result.documentId,
      revision: top.result.revision,
      frameId: 0,
      parentFrameId: -1,
      visible: true,
      focused: true,
    },
    targetDocument: {
      documentId: target.result.documentId,
      revision: target.result.revision,
      frameId: target.frame.frameId,
      parentFrameId: target.frame.parentFrameId,
      visible: true,
      focused: true,
    },
    snapshotId: await snapshotId(activeFrames, repliesByFrame),
    interactionTarget: {
      focusedElement: true,
    },
  }
}
