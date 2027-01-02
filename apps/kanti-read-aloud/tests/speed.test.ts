import { describe, expect, test } from "bun:test"
import {
  SPEED_MAX,
  SPEED_MIN,
  SPEED_PRESETS,
  clampSpeed,
  formatSpeed,
  stepSpeed,
} from "../src/lib/speed"

describe("clampSpeed", () => {
  test("clamps below 0.5x and above 2x", () => {
    expect(clampSpeed(0.1)).toBe(0.5)
    expect(clampSpeed(-3)).toBe(0.5)
    expect(clampSpeed(5)).toBe(2)
  })

  test("passes through values in range, snapped to 2 decimals", () => {
    expect(clampSpeed(1)).toBe(1)
    expect(clampSpeed(1.25)).toBe(1.25)
    expect(clampSpeed(0.8000000001)).toBe(0.8)
  })

  test("falls back to 1x for NaN and Infinity", () => {
    expect(clampSpeed(Number.NaN)).toBe(1)
    expect(clampSpeed(Number.POSITIVE_INFINITY)).toBe(1)
  })
})

describe("stepSpeed", () => {
  test("steps by 0.1 in both directions", () => {
    expect(stepSpeed(1, 1)).toBe(1.1)
    expect(stepSpeed(1, -1)).toBe(0.9)
  })

  test("avoids floating point drift", () => {
    // 0.1 + 0.2 style drift: stepping three times lands exactly on 1.3.
    let speed = 1
    for (let i = 0; i < 3; i++) speed = stepSpeed(speed, 1)
    expect(speed).toBe(1.3)
  })

  test("saturates at the range bounds", () => {
    expect(stepSpeed(SPEED_MAX, 1)).toBe(SPEED_MAX)
    expect(stepSpeed(SPEED_MIN, -1)).toBe(SPEED_MIN)
    expect(stepSpeed(1.95, 1)).toBe(2)
  })
})

describe("SPEED_PRESETS", () => {
  test("presets are the Headway-style set and all within the clamp range", () => {
    expect(SPEED_PRESETS.map((p) => p.value)).toEqual([0.8, 1, 1.2, 1.5])
    for (const preset of SPEED_PRESETS) {
      expect(clampSpeed(preset.value)).toBe(preset.value)
    }
  })
})

describe("formatSpeed", () => {
  test("always shows at least one decimal and an x suffix", () => {
    expect(formatSpeed(1)).toBe("1.0x")
    expect(formatSpeed(1.5)).toBe("1.5x")
    expect(formatSpeed(1.25)).toBe("1.25x")
    expect(formatSpeed(99)).toBe("2.0x")
  })
})
