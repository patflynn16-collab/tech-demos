import type { Brief } from './events'

export const MAX_BRIEFS = 5

/**
 * Deterministic, rule-based splitter: turns a free-form request into 1-5
 * short job briefs. No LLM involved. Order of precedence:
 *   1. explicit lines (newlines, numbered lists, bullets)
 *   2. sequence connectors ("then", "after that", "next", "also", "and then")
 *   3. sentence boundaries, only when a sentence looks like its own task
 * Anything beyond MAX_BRIEFS is merged into the final brief.
 */
export function splitRequest(request: string): Brief[] {
  const text = request.trim()
  if (!text) return []

  let parts = splitLines(text)
  if (parts.length === 1) parts = splitConnectors(parts[0])

  parts = parts.map(cleanPart).filter((p) => p.length > 0)
  if (parts.length === 0) return []

  if (parts.length > MAX_BRIEFS) {
    const head = parts.slice(0, MAX_BRIEFS - 1)
    const tail = parts.slice(MAX_BRIEFS - 1).join('. ')
    parts = [...head, tail]
  }

  return parts.map((prompt, i) => ({
    id: `brief-${i + 1}`,
    title: makeTitle(prompt),
    prompt,
  }))
}

function splitLines(text: string): string[] {
  return text
    .split(/\r?\n+/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ''))
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
}

const CONNECTOR =
  /\s*(?:[.;,]\s+|^|\s+)(?:and\s+then|after\s+that|then|next,?|also|finally|afterwards)\s+/gi

function splitConnectors(text: string): string[] {
  const marked = text.replace(CONNECTOR, (match, offset: number) =>
    offset === 0 ? match : '\u0000',
  )
  const parts = marked.split('\u0000')
  if (parts.length > 1) return parts.map((p) => p.trim()).filter(Boolean)
  return splitSentences(text)
}

function splitSentences(text: string): string[] {
  const sentences = text
    .split(/(?<=[.!?])\s+(?=[A-Z])/)
    .map((s) => s.trim())
    .filter(Boolean)
  // A lone short follow-up sentence is context, not a separate task.
  if (sentences.length > 1 && sentences.every((s) => s.split(/\s+/).length >= 3)) {
    return sentences
  }
  return [text]
}

function cleanPart(part: string): string {
  return part.replace(/^[,;.\s]+/, '').replace(/[\s]+$/, '').trim()
}

function makeTitle(prompt: string): string {
  const words = prompt.replace(/[.!?]+$/, '').split(/\s+/)
  const title = words.slice(0, 8).join(' ')
  return words.length > 8 ? `${title}…` : title
}
