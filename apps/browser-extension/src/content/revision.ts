let revision = 0

const advance = (): void => {
  revision += 1
}

export const documentChanged = advance

new MutationObserver((records) => {
  if (
    records.some((record) => {
      const target = record.target instanceof Element ? record.target : record.target.parentElement
      if (target?.closest('[data-local-text-assistant-ignore]')) {
        return false
      }
      if (
        record.type === 'childList' &&
        [...record.addedNodes, ...record.removedNodes].every(
          (node) => node instanceof Element && node.matches('[data-local-text-assistant-ignore]'),
        )
      ) {
        return false
      }
      return (
        record.type !== 'attributes' ||
        [
          'aria-label',
          'aria-labelledby',
          'aria-describedby',
          'aria-hidden',
          'role',
          'hidden',
          'inert',
          'value',
          'checked',
          'selected',
          'disabled',
          'readonly',
          'required',
          'open',
          'href',
          'src',
          'alt',
          'title',
          'placeholder',
          'lang',
          'contenteditable',
        ].includes(record.attributeName ?? '')
      )
    })
  ) {
    advance()
  }
}).observe(document, { subtree: true, childList: true, characterData: true, attributes: true })

for (const method of ['pushState', 'replaceState'] as const) {
  const original = history[method]
  history[method] = function (...args): void {
    original.apply(this, args)
    advance()
  }
}
addEventListener('popstate', advance)
addEventListener('hashchange', advance)
addEventListener('input', advance, true)
addEventListener('change', advance, true)
addEventListener('selectionchange', advance)
addEventListener('focusin', advance)
addEventListener('focusout', advance)
addEventListener('scroll', advance, true)
addEventListener('resize', advance)
visualViewport?.addEventListener('resize', advance)
visualViewport?.addEventListener('scroll', advance)

export function documentRevision(documentId: string): string {
  return `${documentId}:${revision}`
}

export function documentRevisionNumber(): number {
  return revision
}
