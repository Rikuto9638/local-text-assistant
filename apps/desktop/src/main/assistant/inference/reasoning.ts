const openTag = '<think>'
const closeTag = '</think>'
const skippedThought = /\n[^\S\n]*\n/

function heldTagLength(text: string, tag: string): number {
  for (let length = Math.min(text.length, tag.length - 1); length > 0; length -= 1) {
    if (text.endsWith(tag.slice(0, length))) {
      return length
    }
  }
  return 0
}

function heldVisibleTagLength(text: string): number {
  return Math.max(heldTagLength(text, openTag), heldTagLength(text, closeTag))
}

function withoutBlockGap(text: string): string {
  const leadingWhitespace = text.length - text.trimStart().length
  const lastNewline = text.lastIndexOf('\n', leadingWhitespace - 1)
  return lastNewline < 0 ? text : text.slice(lastNewline + 1)
}

export class ReasoningFilter {
  private buffer = ''
  private reasoning = false
  private thoughtLead = ''
  private thoughtSettled = false
  private started = false
  private removedReasoning = false
  private readonly thinking: boolean

  constructor(thinking = true) {
    this.thinking = thinking
  }

  push(chunk: string): string {
    this.buffer += chunk
    let visible = ''

    while (this.buffer.length > 0) {
      if (this.reasoning) {
        const end = this.buffer.indexOf(closeTag)
        if (end >= 0) {
          this.buffer = this.buffer.slice(end + closeTag.length)
          this.reasoning = false
          continue
        }

        const answer = this.answerOfSkippedThought(this.hold(closeTag))
        if (answer === null) {
          break
        }
        this.buffer = answer + this.buffer
        this.reasoning = false
        continue
      }

      const start = this.buffer.indexOf(openTag)
      const strayEnd = this.buffer.indexOf(closeTag)
      if (strayEnd >= 0 && (start < 0 || strayEnd < start)) {
        visible += this.buffer.slice(0, strayEnd)
        this.buffer = this.buffer.slice(strayEnd + closeTag.length)
        this.removedReasoning = true
        continue
      }
      if (start < 0) {
        visible += this.holdVisibleTag()
        break
      }
      visible += this.buffer.slice(0, start)
      this.buffer = this.buffer.slice(start + openTag.length)
      this.reasoning = true
      this.thoughtLead = ''
      this.thoughtSettled = false
      this.removedReasoning = true
    }

    return this.reveal(visible)
  }

  flush(): string {
    if (this.reasoning) {
      this.buffer = ''
      return ''
    }

    const remaining = this.buffer
    this.buffer = ''
    return this.reveal(remaining)
  }

  private answerOfSkippedThought(content: string): string | null {
    if (this.thinking || this.thoughtSettled) {
      return null
    }
    this.thoughtLead += content
    if (!this.thoughtLead.trim()) {
      return null
    }

    const block = this.thoughtLead
    const lead = block.slice(0, block.length - block.trimStart().length)
    this.thoughtLead = ''
    this.thoughtSettled = true
    return skippedThought.test(lead) ? block : null
  }

  private hold(tag: string): string {
    const held = heldTagLength(this.buffer, tag)
    const released = this.buffer.slice(0, this.buffer.length - held)
    this.buffer = this.buffer.slice(this.buffer.length - held)
    return released
  }

  private holdVisibleTag(): string {
    const held = heldVisibleTagLength(this.buffer)
    const released = this.buffer.slice(0, this.buffer.length - held)
    this.buffer = this.buffer.slice(this.buffer.length - held)
    return released
  }

  private reveal(text: string): string {
    if (this.started || !this.removedReasoning) {
      this.started ||= text.trim().length > 0
      return text
    }
    const visible = withoutBlockGap(text)
    this.started = visible.trim().length > 0
    return visible
  }
}
