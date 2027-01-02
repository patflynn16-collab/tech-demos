import { describe, expect, test } from "bun:test"
import {
  formatBytes,
  formatMs,
  formatRtf,
  formatSeconds,
  realTimeFactor,
  samplesToSeconds,
} from "../src/lib/stats"

describe("realTimeFactor", () => {
  test("computes seconds of compute per second of audio", () => {
    // 2 s of synthesis for 10 s of audio → 0.2 (5x faster than real time).
    expect(realTimeFactor(2000, 10)).toBeCloseTo(0.2, 10)
    // Slower than real time.
    expect(realTimeFactor(3000, 2)).toBeCloseTo(1.5, 10)
  })

  test("rejects non-positive audio durations and negative times", () => {
    expect(realTimeFactor(1000, 0)).toBeNull()
    expect(realTimeFactor(1000, -1)).toBeNull()
    expect(realTimeFactor(-5, 2)).toBeNull()
    expect(realTimeFactor(Number.NaN, 2)).toBeNull()
  })
})

describe("samplesToSeconds", () => {
  test("converts sample counts at the engine rate", () => {
    expect(samplesToSeconds(24000, 24000)).toBe(1)
    expect(samplesToSeconds(60000, 24000)).toBeCloseTo(2.5, 10)
    expect(samplesToSeconds(100, 0)).toBe(0)
  })
})

describe("formatting", () => {
  test("formatMs switches to seconds at 1000 ms", () => {
    expect(formatMs(250)).toBe("250 ms")
    expect(formatMs(1500)).toBe("1.50 s")
  })

  test("formatSeconds shows tenths under 10 s and minutes over 60 s", () => {
    expect(formatSeconds(3.25)).toBe("3.3 s")
    expect(formatSeconds(42)).toBe("42 s")
    expect(formatSeconds(95)).toBe("1m 35s")
  })

  test("formatBytes picks sensible units", () => {
    expect(formatBytes(512)).toBe("512 B")
    expect(formatBytes(254 * 1024)).toBe("254 KB")
    expect(formatBytes(1024 * 1024 * 3)).toBe("3.0 MB")
  })

  test("formatRtf renders two decimals with a real-time suffix", () => {
    expect(formatRtf(0.2)).toBe("0.20× RT")
  })
})
