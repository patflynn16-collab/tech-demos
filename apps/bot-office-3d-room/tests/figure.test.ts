import { describe, expect, test } from 'bun:test'
import {
  BODY_PART,
  BODY_PARTS_PER_BOT,
  GLOW_PART,
  GLOW_PARTS_PER_BOT,
  STATUS_POSES,
  approach,
  botFromBodyInstance,
  botFromGlowInstance,
  standupPulse,
} from '../src/lib/figure'
import { BOTS, STATUS_ORDER } from '../src/lib/bots'

describe('instance picking maps', () => {
  test('part tables are dense, unique and sized consistently', () => {
    const bodyIdx = Object.values(BODY_PART)
    expect(new Set(bodyIdx).size).toBe(BODY_PARTS_PER_BOT)
    expect(Math.max(...bodyIdx)).toBe(BODY_PARTS_PER_BOT - 1)
    const glowIdx = Object.values(GLOW_PART)
    expect(new Set(glowIdx).size).toBe(GLOW_PARTS_PER_BOT)
    expect(Math.max(...glowIdx)).toBe(GLOW_PARTS_PER_BOT - 1)
  })

  test('every instance of every bot picks back to its own bot', () => {
    for (let bot = 0; bot < BOTS.length; bot++) {
      for (let p = 0; p < BODY_PARTS_PER_BOT; p++) {
        expect(botFromBodyInstance(bot * BODY_PARTS_PER_BOT + p)).toBe(bot)
      }
      for (let p = 0; p < GLOW_PARTS_PER_BOT; p++) {
        expect(botFromGlowInstance(bot * GLOW_PARTS_PER_BOT + p)).toBe(bot)
      }
    }
  })
})

describe('status poses', () => {
  test('every status has a pose with finite numbers', () => {
    for (const status of STATUS_ORDER) {
      const pose = STATUS_POSES[status]
      for (const value of Object.values(pose)) expect(Number.isFinite(value)).toBe(true)
    }
  })

  test('focus leans in hardest, idle leans back', () => {
    expect(STATUS_POSES.focus.lean).toBeGreaterThan(STATUS_POSES.active.lean)
    expect(STATUS_POSES.active.lean).toBeGreaterThan(0)
    expect(STATUS_POSES.idle.lean).toBeLessThan(0)
  })

  test('active types hardest and brightest; idle rests hands and dims the visor', () => {
    expect(STATUS_POSES.active.typing).toBe(1)
    expect(STATUS_POSES.focus.typing).toBeGreaterThan(0)
    expect(STATUS_POSES.focus.typing).toBeLessThan(STATUS_POSES.active.typing)
    expect(STATUS_POSES.idle.typing).toBe(0)

    expect(STATUS_POSES.active.armRest).toBe(0)
    expect(STATUS_POSES.focus.armRest).toBe(0)
    expect(STATUS_POSES.idle.armRest).toBe(1)

    expect(STATUS_POSES.active.visor).toBe(1)
    expect(STATUS_POSES.idle.visor).toBeLessThan(0.5)
  })

  test('focus pulses the visor hardest; only idle sways', () => {
    expect(STATUS_POSES.focus.visorPulse).toBeGreaterThan(STATUS_POSES.active.visorPulse)
    expect(STATUS_POSES.idle.sway).toBeGreaterThan(0)
    expect(STATUS_POSES.active.sway).toBe(0)
    expect(STATUS_POSES.focus.sway).toBe(0)
  })

  test('idle breathes slower than active', () => {
    expect(STATUS_POSES.idle.breathSpeed).toBeLessThan(STATUS_POSES.active.breathSpeed)
  })
})

describe('approach smoothing', () => {
  test('moves monotonically toward the target without overshoot', () => {
    let value = 0
    for (let step = 0; step < 60; step++) {
      const next = approach(value, 1, 1 / 60)
      expect(next).toBeGreaterThan(value)
      expect(next).toBeLessThanOrEqual(1)
      value = next
    }
    expect(value).toBeGreaterThan(0.5)
  })

  test('is frame-rate independent: 1×dt equals 2×(dt/2)', () => {
    const once = approach(0, 1, 1 / 30)
    const twice = approach(approach(0, 1, 1 / 60), 1, 1 / 60)
    expect(once).toBeCloseTo(twice, 10)
  })

  test('holds steady at the target and tolerates dt = 0', () => {
    expect(approach(0.7, 0.7, 1 / 60)).toBeCloseTo(0.7, 10)
    expect(approach(0.2, 1, 0)).toBeCloseTo(0.2, 10)
  })
})

describe('standup pulse', () => {
  test('is exactly zero outside the [0, 1] window', () => {
    for (const p of [-1, -0.001, 1.001, 5, -Infinity]) {
      expect(standupPulse(p)).toEqual({ nod: 0, flash: 0 })
    }
  })

  test('flashes gold with a smooth envelope peaking mid-pulse', () => {
    expect(standupPulse(0).flash).toBeCloseTo(0, 5)
    expect(standupPulse(1).flash).toBeCloseTo(0, 5)
    expect(standupPulse(0.5).flash).toBeCloseTo(1, 5)
    expect(standupPulse(0.25).flash).toBeGreaterThan(0.5)
  })

  test('nods several times, bounded, and settles back to zero', () => {
    let crossings = 0
    let prev = standupPulse(0).nod
    for (let step = 1; step <= 100; step++) {
      const { nod } = standupPulse(step / 100)
      expect(Math.abs(nod)).toBeLessThanOrEqual(0.25)
      if ((nod > 0.001 && prev < -0.001) || (nod < -0.001 && prev > 0.001)) crossings++
      if (Math.abs(nod) > 0.001 || Math.abs(prev) > 0.001) prev = nod
    }
    expect(crossings).toBeGreaterThanOrEqual(3)
    expect(Math.abs(standupPulse(1).nod)).toBeCloseTo(0, 5)
  })
})
