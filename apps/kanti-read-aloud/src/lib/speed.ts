export const SPEED_MIN = 0.5
export const SPEED_MAX = 2
export const SPEED_STEP = 0.1

export interface SpeedPreset {
  label: string
  value: number
}

export const SPEED_PRESETS: SpeedPreset[] = [
  { label: "0.8x", value: 0.8 },
  { label: "Normal", value: 1 },
  { label: "1.2x", value: 1.2 },
  { label: "1.5x", value: 1.5 },
]

/** Clamp to [0.5, 2] and snap to 2 decimals; invalid input falls back to 1. */
export function clampSpeed(value: number): number {
  if (!Number.isFinite(value)) return 1
  const clamped = Math.min(SPEED_MAX, Math.max(SPEED_MIN, value))
  return Math.round(clamped * 100) / 100
}

/** Step by ±0.1, staying on tidy multiples and inside the clamp range. */
export function stepSpeed(current: number, direction: 1 | -1): number {
  const next = clampSpeed(current) + direction * SPEED_STEP
  return clampSpeed(Math.round(next * 10) / 10)
}

/** "1x" → "1.0x", "1.25" → "1.25x". */
export function formatSpeed(value: number): string {
  const v = clampSpeed(value)
  const text = Number.isInteger(v * 10) ? v.toFixed(1) : v.toFixed(2)
  return `${text}x`
}
