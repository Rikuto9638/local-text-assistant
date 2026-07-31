const openTag = '<think>'
const closeTag = '</think>'

function heldTagLength(text: string, tag: string): number {
  for (let length = Math.min(text.length, tag.length - 1); length > 0; length -= 1) {
    if (text.endsWith(tag.slice(0, length))) {
      return length
    }
  }
  return 0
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
  private reasoningText = ''
  private started = false
  private removedReasoning = false

  /**
   * @param thinking whether the model was asked to reason. It decides what an unfinished block
   * meant once the stream ends; see {@link flush}.
   */
  constructor(private readonly thinking = true) {}

  push(chunk: string): string {
    this.buffer += chunk
    let visible = ''

    while (this.buffer.length > 0) {
      if (this.reasoning) {
        const end = this.buffer.indexOf(closeTag)
        if (end < 0) {
          // Held back rather than dropped: an unfinished block may turn out to be the answer.
          this.reasoningText += this.hold(closeTag)
          break
        }
        this.buffer = this.buffer.slice(end + closeTag.length)
        this.reasoningText = ''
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
      this.removedReasoning = true
    }

    return this.reveal(visible)
  }

  /**
   * A block that never closed means one of two things. With thinking switched off, the model
   * opened `<think>`, left it empty and answered without closing it, so the block holds the
   * answer. With thinking on there is no answer at all: the thought ran out of token budget.
   */
  flush(): string {
    if (this.reasoning) {
      const answer = this.thinking ? '' : this.reasoningText
      this.reasoning = false
      this.reasoningText = ''
      this.buffer = ''
      return this.reveal(answer)
    }
    // Text held back in case it grew into an opening tag never did, so it is ordinary text.
    const remaining = this.buffer
    this.buffer = ''
    return this.reveal(remaining)
  }

  /** Keeps only the trailing characters that could still grow into `tag`, returning the rest. */
  private hold(tag: string): string {
    const held = heldTagLength(this.buffer, tag)
    const released = this.buffer.slice(0, this.buffer.length - held)
    this.buffer = this.buffer.slice(this.buffer.length - held)
    return released
  }

  /**
   * Reasoning models leave a blank line between `</think>` and the answer, so that gap is dropped.
   * Leading whitespace of a plain answer is kept, because an inline completion often has to start
   * with a space to join the word being typed.
   */
  private reveal(text: string): string {
    if (this.started || !this.removedReasoning) {
      this.started ||= text.trim().length > 0
      return text
    }
    const visible = text.trimStart()
    this.started = visible.length > 0
    return visible
  }
}
