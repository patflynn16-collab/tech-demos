/** A sentence chunk with its position in the source text. */
export interface SentenceChunk {
  text: string
  /** Index of the first character in the source text. */
  start: number
  /** Index one past the last character in the source text. */
  end: number
}

/** Abbreviations whose trailing period should not end a sentence. */
const ABBREVIATIONS = new Set([
  "mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st",
  "vs", "etc", "approx", "dept", "est", "min", "max",
  "e.g", "i.e", "no", "inc", "ltd", "co", "a.m", "p.m",
])

function endsWithAbbreviation(textBefore: string): boolean {
  const match = /(\S+)$/.exec(textBefore)
  if (!match) return false
  const word = match[1].toLowerCase().replace(/^[("'[]+/, "")
  if (/^[a-z]$/.test(word)) return true // single initial, "J."
  return ABBREVIATIONS.has(word)
}

/**
 * Split text into sentence chunks for per-sentence synthesis.
 *
 * Boundaries are `.`, `!` or `?` runs (with trailing quotes/parens) followed
 * by whitespace or end of text, plus newlines. Decimal numbers ("9.5"),
 * single initials and common abbreviations do not end a sentence.
 * Offsets into the original text are preserved so the UI can highlight
 * the sentence currently being spoken.
 */
export function splitSentences(text: string): SentenceChunk[] {
  const chunks: SentenceChunk[] = []
  let start = 0
  let i = 0

  const push = (end: number) => {
    const raw = text.slice(start, end)
    const leading = raw.length - raw.trimStart().length
    const trimmed = raw.trim()
    if (trimmed.length > 0) {
      chunks.push({
        text: trimmed,
        start: start + leading,
        end: start + leading + trimmed.length,
      })
    }
    start = end
  }

  while (i < text.length) {
    const ch = text[i]

    if (ch === "\n") {
      push(i)
      i++
      start = i
      continue
    }

    if (ch === "." || ch === "!" || ch === "?") {
      // Consume the whole terminator run ("...", "?!") plus closing quotes.
      let j = i + 1
      while (j < text.length && /[.!?"')\]]/.test(text[j])) j++

      const atEnd = j >= text.length
      const beforeWhitespace = !atEnd && /\s/.test(text[j])

      // "9.5" — a period between digits is a decimal point, not a boundary.
      const isDecimal =
        ch === "." && j === i + 1 && i > 0 &&
        /\d/.test(text[i - 1]) && !atEnd && /\d/.test(text[j])

      const isAbbrev =
        ch === "." && j === i + 1 && endsWithAbbreviation(text.slice(start, i))

      if ((atEnd || beforeWhitespace) && !isDecimal && !isAbbrev) {
        push(j)
        i = j
        continue
      }
    }
    i++
  }
  push(text.length)
  return chunks
}

/** Weights (by character count) used for playback progress across sentences. */
export function sentenceWeights(chunks: SentenceChunk[]): number[] {
  const total = chunks.reduce((sum, c) => sum + c.text.length, 0)
  if (total === 0) return chunks.map(() => 0)
  return chunks.map((c) => c.text.length / total)
}
