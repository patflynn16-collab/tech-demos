import { describe, expect, test } from "bun:test"
import { sentenceWeights, splitSentences } from "../src/lib/sentences"

describe("splitSentences", () => {
  test("splits simple sentences on . ! ?", () => {
    const chunks = splitSentences("Route seven is ahead. All crates are cold! Ready?")
    expect(chunks.map((c) => c.text)).toEqual([
      "Route seven is ahead.",
      "All crates are cold!",
      "Ready?",
    ])
  })

  test("keeps decimal numbers together", () => {
    const chunks = splitSentences("Battery health averages 91.5 percent. Van six is out.")
    expect(chunks.map((c) => c.text)).toEqual([
      "Battery health averages 91.5 percent.",
      "Van six is out.",
    ])
  })

  test("does not split after common abbreviations or initials", () => {
    expect(splitSentences("Service is at 2 p.m. today.").length).toBe(1)
    expect(splitSentences("Dr. Reyes approved the route.").length).toBe(1)
    expect(splitSentences("Riders J. Lee and K. Park are on call.").length).toBe(1)
  })

  test("treats newlines as sentence boundaries", () => {
    const chunks = splitSentences("First line without a period\nSecond line.")
    expect(chunks.map((c) => c.text)).toEqual([
      "First line without a period",
      "Second line.",
    ])
  })

  test("handles ellipses and stacked terminators as one boundary", () => {
    const chunks = splitSentences("Hold on... Now go?! Done.")
    expect(chunks.map((c) => c.text)).toEqual(["Hold on...", "Now go?!", "Done."])
  })

  test("keeps trailing text without a terminator", () => {
    const chunks = splitSentences("Done. And one more thing")
    expect(chunks.map((c) => c.text)).toEqual(["Done.", "And one more thing"])
  })

  test("returns no chunks for blank input", () => {
    expect(splitSentences("")).toEqual([])
    expect(splitSentences("   \n  ")).toEqual([])
  })

  test("preserves source offsets for highlighting", () => {
    const text = "  One two. Three four!  "
    const [first, second] = splitSentences(text)
    expect(text.slice(first.start, first.end)).toBe("One two.")
    expect(text.slice(second.start, second.end)).toBe("Three four!")
  })
})

describe("sentenceWeights", () => {
  test("weights sentences by character count and sums to 1", () => {
    const chunks = splitSentences("Tiny. A much longer sentence over here.")
    const weights = sentenceWeights(chunks)
    expect(weights.length).toBe(2)
    expect(weights[1]).toBeGreaterThan(weights[0])
    expect(weights.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10)
  })

  test("returns zeros for no content", () => {
    expect(sentenceWeights([])).toEqual([])
  })
})
