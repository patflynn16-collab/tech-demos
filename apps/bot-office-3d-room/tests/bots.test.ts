import { describe, expect, test } from 'bun:test'
import {
  BOTS,
  CAMERA_PRESETS,
  DESKS,
  PRESET_IDS,
  STATUS_ORDER,
  deskCameraPose,
  deskFacing,
  deskTransforms,
  nextStatus,
} from '../src/lib/bots'

describe('fleet roster', () => {
  test('has exactly 8 bots with unique ids, names and accents', () => {
    expect(BOTS.length).toBe(8)
    expect(new Set(BOTS.map((b) => b.id)).size).toBe(8)
    expect(new Set(BOTS.map((b) => b.name)).size).toBe(8)
    expect(new Set(BOTS.map((b) => b.accent)).size).toBe(8)
  })

  test('every bot has a valid hex accent and a known initial status', () => {
    for (const bot of BOTS) {
      expect(bot.accent).toMatch(/^#[0-9a-f]{6}$/)
      expect(STATUS_ORDER).toContain(bot.initialStatus)
    }
  })
})

describe('status machine', () => {
  test('cycles active → focus → idle → active', () => {
    expect(nextStatus('active')).toBe('focus')
    expect(nextStatus('focus')).toBe('idle')
    expect(nextStatus('idle')).toBe('active')
  })

  test('three applications return to the starting status', () => {
    for (const s of STATUS_ORDER) {
      expect(nextStatus(nextStatus(nextStatus(s)))).toBe(s)
    }
  })
})

describe('desk layout', () => {
  test('one desk per bot, none overlapping (min 3m apart)', () => {
    expect(DESKS.length).toBe(BOTS.length)
    for (let i = 0; i < DESKS.length; i++) {
      for (let j = i + 1; j < DESKS.length; j++) {
        const [ax, , az] = DESKS[i].position
        const [bx, , bz] = DESKS[j].position
        const dist = Math.hypot(ax - bx, az - bz)
        expect(dist).toBeGreaterThanOrEqual(3)
      }
    }
  })

  test('desks sit on the floor and face the central aisle', () => {
    for (const desk of DESKS) {
      expect(desk.position[1]).toBe(0)
      const [, fz] = deskFacing(desk)
      // Facing must point back toward z = 0 from the desk's row.
      expect(Math.sign(fz)).toBe(-Math.sign(desk.position[2]))
    }
  })

  test('deskTransforms scales to other fleet sizes', () => {
    expect(deskTransforms(4).length).toBe(4)
    expect(deskTransforms(6)[5].rotationY).toBeCloseTo(Math.PI)
  })
})

describe('camera poses', () => {
  test('desk pose looks at the desk from the aisle side, above desk height', () => {
    for (let i = 0; i < DESKS.length; i++) {
      const pose = deskCameraPose(i)
      const desk = DESKS[i]
      const dx = pose.position[0] - desk.position[0]
      const dz = pose.position[2] - desk.position[2]
      expect(Math.hypot(dx, dz)).toBeGreaterThan(2)
      expect(Math.hypot(dx, dz)).toBeLessThan(5)
      expect(pose.position[1]).toBeGreaterThan(1.5)
      expect(pose.target[0]).toBe(desk.position[0])
      expect(pose.target[2]).toBe(desk.position[2])
      // Camera stands on the aisle side of the desk.
      expect(Math.sign(dz)).toBe(-Math.sign(desk.position[2]))
    }
  })

  test('zoomOut pulls the desk pose further back and higher (portrait phones)', () => {
    const near = deskCameraPose(2)
    const far = deskCameraPose(2, 1.5)
    const d = (p: typeof near) =>
      Math.hypot(p.position[0] - p.target[0], p.position[2] - p.target[2])
    expect(d(far)).toBeGreaterThan(d(near))
    expect(far.position[1]).toBeGreaterThan(near.position[1])
    expect(far.target).toEqual(near.target)
  })

  test('all four presets exist with finite, distinct positions', () => {
    expect(PRESET_IDS.length).toBe(4)
    const keys = new Set<string>()
    for (const id of PRESET_IDS) {
      const { pose, label } = CAMERA_PRESETS[id]
      expect(label.length).toBeGreaterThan(0)
      for (const v of [...pose.position, ...pose.target]) expect(Number.isFinite(v)).toBe(true)
      keys.add(pose.position.join(','))
    }
    expect(keys.size).toBe(4)
  })

  test('top-down preset is overhead', () => {
    const { pose } = CAMERA_PRESETS.topDown
    expect(pose.position[1]).toBeGreaterThan(10)
    expect(Math.abs(pose.position[0])).toBeLessThan(1)
    expect(Math.abs(pose.position[2])).toBeLessThan(1)
  })
})
