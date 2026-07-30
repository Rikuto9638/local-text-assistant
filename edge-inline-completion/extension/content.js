// Content script:
//  1. 編集中フィールド周辺のページコンテキスト (HTML / JavaScript) を LLM 向けに抽出
//  2. background 経由で Native Messaging ホストに補完を依頼
//  3. 候補をゴーストテキスト (灰色) で表示。Tab で確定、Esc で破棄。
//
// 簡単化のため、補完はキャレットがフィールド末尾にあるときだけ提示する。

;(() => {
  'use strict'

  const DEBOUNCE_MS = 400
  const MIN_TEXT_LENGTH = 3 // これ未満の入力では補完を要求しない
  const PAGE_TEXT_LIMIT = 2000
  const INLINE_SCRIPT_LIMIT = 200

  /** @type {{el: Element, text: string, kind: "field"|"editable", overlay: HTMLElement|null, ghostSpan: HTMLElement|null} | null} */
  let active = null // 表示中のゴースト
  let debounceTimer = 0
  let requestToken = 0 // 古い応答を破棄するためのトークン
  let inFlightRequestId = null // 進行中リクエストの ID (キャンセル用)

  // ---------------------------------------------------------------
  // 対象フィールドの判定
  // ---------------------------------------------------------------

  const TEXT_INPUT_TYPES = new Set(['text', 'search', 'url', 'tel', ''])

  function targetKind(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return null
    if (el.tagName === 'TEXTAREA') return 'field'
    if (el.tagName === 'INPUT') {
      const type = (el.getAttribute('type') || '').toLowerCase()
      return TEXT_INPUT_TYPES.has(type) ? 'field' : null
    }
    if (el.isContentEditable) return 'editable'
    return null
  }

  // ---------------------------------------------------------------
  // ページコンテキスト抽出 (LLM に渡す情報)
  // ---------------------------------------------------------------

  function fieldLabel(el) {
    if (el.id) {
      const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`)
      if (label) return label.innerText.trim().slice(0, 200)
    }
    const wrapping = el.closest('label')
    if (wrapping) return wrapping.innerText.trim().slice(0, 200)
    return (el.getAttribute('aria-label') || el.getAttribute('placeholder') || '').slice(0, 200)
  }

  function collectScripts() {
    const scripts = Array.from(document.scripts)
    const external = scripts
      .filter((s) => s.src)
      .slice(0, 10)
      .map((s) => s.src)
    const inline = scripts
      .filter((s) => !s.src && s.textContent.trim())
      .slice(0, 5)
      .map((s) => s.textContent.trim().slice(0, INLINE_SCRIPT_LIMIT))
    return { totalCount: scripts.length, external, inline }
  }

  function nearbyHtml(el) {
    // フィールドを含む直近のフォーム/セクションの HTML を切り詰めて渡す
    const container = el.closest('form, section, article, main, fieldset') || el.parentElement || el
    return container.outerHTML.slice(0, 3000)
  }

  function buildContext(el) {
    return {
      url: location.href,
      title: document.title,
      field: {
        tag: el.tagName.toLowerCase(),
        type: el.getAttribute?.('type') || '',
        name: el.getAttribute?.('name') || '',
        id: el.id || '',
        label: fieldLabel(el),
      },
      nearbyHtml: nearbyHtml(el),
      pageText: (document.body?.innerText || '').slice(0, PAGE_TEXT_LIMIT),
      scripts: collectScripts(),
    }
  }

  // ---------------------------------------------------------------
  // キャレット位置とテキスト取得
  // ---------------------------------------------------------------

  function caretAtEndOfField(el) {
    return el.selectionStart === el.selectionEnd && el.selectionEnd === el.value.length
  }

  function caretAtEndOfEditable(el) {
    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false
    const range = sel.getRangeAt(0)
    if (!el.contains(range.endContainer)) return false
    const after = range.cloneRange()
    after.selectNodeContents(el)
    after.setStart(range.endContainer, range.endOffset)
    return after.toString().trim() === ''
  }

  // ---------------------------------------------------------------
  // ゴーストテキスト表示: textarea / input (ミラーオーバーレイ方式)
  // ---------------------------------------------------------------

  const MIRROR_STYLES = [
    'fontFamily',
    'fontSize',
    'fontWeight',
    'fontStyle',
    'letterSpacing',
    'wordSpacing',
    'textTransform',
    'textIndent',
    'textAlign',
    'lineHeight',
    'paddingTop',
    'paddingRight',
    'paddingBottom',
    'paddingLeft',
    'borderTopWidth',
    'borderRightWidth',
    'borderBottomWidth',
    'borderLeftWidth',
    'boxSizing',
    'direction',
  ]

  function createFieldOverlay(el, completion) {
    const overlay = document.createElement('div')
    overlay.className = 'lic-ghost-overlay'
    const cs = getComputedStyle(el)
    for (const prop of MIRROR_STYLES) overlay.style[prop] = cs[prop]
    overlay.style.borderStyle = 'solid'
    overlay.style.borderColor = 'transparent'
    if (el.tagName === 'TEXTAREA') {
      overlay.style.whiteSpace = 'pre-wrap'
      overlay.style.overflowWrap = cs.overflowWrap === 'normal' ? 'break-word' : cs.overflowWrap
    } else {
      overlay.style.whiteSpace = 'pre'
    }

    const prefix = document.createElement('span')
    prefix.className = 'lic-prefix'
    prefix.textContent = el.value
    const ghost = document.createElement('span')
    ghost.className = 'lic-ghost-text'
    ghost.textContent = completion
    overlay.append(prefix, ghost)

    document.body.appendChild(overlay)
    positionOverlay(el, overlay)
    return overlay
  }

  function positionOverlay(el, overlay) {
    const rect = el.getBoundingClientRect()
    overlay.style.left = `${rect.left + window.scrollX}px`
    overlay.style.top = `${rect.top + window.scrollY}px`
    overlay.style.width = `${rect.width}px`
    overlay.style.height = `${rect.height}px`
    overlay.scrollTop = el.scrollTop
    overlay.scrollLeft = el.scrollLeft
  }

  // ---------------------------------------------------------------
  // ゴーストテキスト表示: contenteditable (span 挿入方式)
  // ---------------------------------------------------------------

  function insertEditableGhost(completion) {
    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0) return null
    const range = sel.getRangeAt(0).cloneRange()
    const span = document.createElement('span')
    span.className = 'lic-ghost-inline'
    span.contentEditable = 'false'
    span.textContent = completion
    range.collapse(false)
    range.insertNode(span)
    // キャレットは span の直前に戻す
    sel.collapseToStart?.()
    return span
  }

  // ---------------------------------------------------------------
  // ゴーストの表示・破棄・確定
  // ---------------------------------------------------------------

  function showGhost(el, kind, completion) {
    clearGhost()
    if (!completion) return
    if (kind === 'field') {
      const overlay = createFieldOverlay(el, completion)
      active = { el, kind, text: completion, overlay, ghostSpan: null }
    } else {
      const span = insertEditableGhost(completion)
      if (!span) return
      active = { el, kind, text: completion, overlay: null, ghostSpan: span }
    }
  }

  function clearGhost() {
    if (!active) return
    active.overlay?.remove()
    active.ghostSpan?.remove()
    active = null
  }

  function acceptGhost() {
    if (!active) return false
    const { el, kind, text } = active
    clearGhost()
    if (kind === 'field') {
      const pos = el.value.length
      el.setRangeText(text, pos, pos, 'end')
      el.dispatchEvent(new Event('input', { bubbles: true }))
    } else {
      el.focus()
      document.execCommand('insertText', false, text)
    }
    return true
  }

  // ---------------------------------------------------------------
  // 補完リクエスト
  // ---------------------------------------------------------------

  function textBeforeCaret(el, kind) {
    if (kind === 'field') return el.value
    return el.innerText
  }

  // 進行中の推論を打ち切る。応答を捨てるだけでなくアプリ側の生成も止めるため、
  // 次の入力に対する補完がすぐ始められる。
  function abortInFlight() {
    if (!inFlightRequestId) return
    const requestId = inFlightRequestId
    inFlightRequestId = null
    chrome.runtime.sendMessage({ type: 'cancel', requestId }, () => {
      void chrome.runtime.lastError // background 不在は無視
    })
  }

  function scheduleCompletion(el, kind) {
    clearTimeout(debounceTimer)
    abortInFlight()
    const token = ++requestToken
    debounceTimer = setTimeout(() => {
      const atEnd = kind === 'field' ? caretAtEndOfField(el) : caretAtEndOfEditable(el)
      if (!atEnd || document.activeElement !== el) return
      const textBefore = textBeforeCaret(el, kind)
      if (textBefore.trim().length < MIN_TEXT_LENGTH) return

      const requestId = crypto.randomUUID()
      const payload = {
        textBefore,
        textAfter: '',
        context: buildContext(el),
      }

      inFlightRequestId = requestId
      chrome.runtime.sendMessage({ type: 'complete', requestId, payload }, (res) => {
        if (inFlightRequestId === requestId) inFlightRequestId = null
        if (chrome.runtime.lastError) return // background 不在など
        if (token !== requestToken) return // 入力が進んでいたら破棄
        if (!res?.ok || !res.completion) return
        if (document.activeElement !== el) return
        if (kind === 'field' && el.value !== textBefore) return
        showGhost(el, kind, res.completion)
      })
    }, DEBOUNCE_MS)
  }

  // ---------------------------------------------------------------
  // イベント配線
  // ---------------------------------------------------------------

  document.addEventListener(
    'input',
    (e) => {
      const kind = targetKind(e.target)
      if (!kind) return
      clearGhost()
      scheduleCompletion(e.target, kind)
    },
    true,
  )

  document.addEventListener(
    'keydown',
    (e) => {
      if (!active || e.target !== active.el) return
      if (e.key === 'Tab' && !e.shiftKey) {
        e.preventDefault()
        e.stopPropagation()
        requestToken++ // 進行中のリクエストを無効化
        abortInFlight()
        acceptGhost()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        requestToken++ // Esc: 現在の候補と進行中のリクエストを無効化
        abortInFlight()
        clearGhost()
      }
    },
    true,
  )

  document.addEventListener(
    'focusout',
    () => {
      requestToken++
      clearTimeout(debounceTimer)
      abortInFlight()
      clearGhost()
    },
    true,
  )

  document.addEventListener('selectionchange', () => {
    // キャレットが末尾以外へ移動したらゴーストを消す
    if (!active) return
    const { el, kind } = active
    const atEnd = kind === 'field' ? caretAtEndOfField(el) : caretAtEndOfEditable(el)
    if (!atEnd) clearGhost()
  })

  const reposition = () => {
    if (active?.overlay) positionOverlay(active.el, active.overlay)
  }
  window.addEventListener('scroll', reposition, true)
  window.addEventListener('resize', reposition)
})()
