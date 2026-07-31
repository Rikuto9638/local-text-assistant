const openTag = '<think>'
const closeTag = '</think>'

/**
 * Qwen3 renders a thought it was told to skip as `<think>\n\n</think>`, so a blank line is what an
 * honoured `/no_think` looks like. A model without the switch starts its thought on the next line
 * instead, which is how the two are told apart when the block never closes.
 */
const skippedThought = /\n[^\S\n]*\n/

function heldTagLength(text: string, tag: string): number {
  for (let length = Math.min(text.length, tag.length - 1); length > 0; length -= 1) {
    if (text.endsWith(tag.slice(0, length))) {
      return length
    }
  }
  return 0
}

/**
 * Drops the blank line a reasoning model leaves after `</think>`, up to and including the last
 * newline. Spaces past it are kept, because an inline completion often has to start with one to
 * join the word being typed.
 */
function withoutBlockGap(text: string): string {
  const lead = text.length - text.trimStart().length
  const lastNewline = text.lastIndexOf('\n', lead - 1)
  return lastNewline < 0 ? text : text.slice(lastNewline + 1)
}

/**
 * Drops the `<think>` blocks that reasoning models emit before their answer. Tags can be split
 * across streamed chunks, so a trailing partial tag is held back until the next chunk arrives.
 * A literal `<think>` that a model writes as part of an answer is removed as well, which is an
 * accepted trade-off for keeping this simple.
 */
export class ReasoningFilter {
  private buffer = ''
  private reasoning = false
  private thoughtLead = ''
  private thoughtSettled = false
  private started = false
  private removedReasoning = false

  /**
   * @param thinking whether the model was asked to reason. With it switched off a block that
   * never closes may hold the answer rather than a thought; see {@link answerOfSkippedThought}.
   */
  constructor(private readonly thinking = true) {}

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
      if (start < 0) {
        visible += this.hold(openTag)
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

  /** A block still open at the end of the stream is a thought that ran out of token budget. */
  flush(): string {
    if (this.reasoning) {
      this.buffer = ''
      return ''
    }
    // Text held back in case it grew into an opening tag never did, so it is ordinary text.
    const remaining = this.buffer
    this.buffer = ''
    return this.reveal(remaining)
  }

  /**
   * Decides, the first time a block produces something other than whitespace, whether the model
   * skipped the thought and went straight to the answer. Returns that answer when it did, and
   * null while the block holds a real thought — including for every later chunk of it, so a model
   * that ignores `/no_think` never has its reasoning shown as the result.
   */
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
    // Returned whole so that the usual gap handling keeps a joining space, dropping only newlines.
    return skippedThought.test(lead) ? block : null
  }

  /** Keeps only the trailing characters that could still grow into `tag`, returning the rest. */
  private hold(tag: string): string {
    const held = heldTagLength(this.buffer, tag)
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
