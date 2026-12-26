import { describe, expect, test } from 'bun:test'
import {
  CAMERA_PRESETS,
  ORIENTATIONS,
  PERGOLA_BLOCK_ALT_DEG,
  PRESET_IDS,
  lotRotationY,
  orientationById,
  patioStatus,
  skyState,
  wrapDeg,
} from '../src/lib/lot'
import { seasonById, sunPosition } from '../src/lib/solar'

describe('orientations', () => {
  test('four compass orientations with the right bearings', () => {
    expect(ORIENTATIONS.map((o) => o.id)).toEqual(['north', 'east', 'south', 'west'])
    expect(orientationById('north').bearingDeg).toBe(0)
    expect(orientationById('east').bearingDeg).toBe(90)
    expect(orientationById('south').bearingDeg).toBe(180)
    expect(orientationById('west').bearingDeg).toBe(270)
  })

  test('lot rotation maps the patio (+X local) onto each bearing', () => {
    // Facing vector after rotY: (cos r, 0, −sin r); bearing vector: (sin B, 0, −cos B).
    for (const o of ORIENTATIONS) {
      const r = lotRotationY(o.bearingDeg)
      const fx = Math.cos(r)
      const fz = -Math.sin(r)
      const bx = Math.sin((o.bearingDeg * Math.PI) / 180)
      const bz = -Math.cos((o.bearingDeg * Math.PI) / 180)
      expect(fx).toBeCloseTo(bx, 10)
      expect(fz).toBeCloseTo(bz, 10)
    }
  })
})

describe('wrapDeg', () => {
  test('wraps into [−180, 180]', () => {
    expect(wrapDeg(0)).toBe(0)
    expect(wrapDeg(190)).toBe(-170)
    expect(wrapDeg(-190)).toBe(170)
    expect(wrapDeg(360)).toBe(0)
    expect(wrapDeg(90)).toBe(90)
  })
})

describe('patio sun/shade classifier', () => {
  test('sun below the horizon is night regardless of orientation/pergola', () => {
    expect(patioStatus(-3, 100, 90, false).id).toBe('night')
    expect(patioStatus(0, 180, 180, true).id).toBe('night')
  })

  test('sun behind the house leaves the patio house-shaded', () => {
    // Patio faces east (90°); late-afternoon sun from the west (270°).
    expect(patioStatus(30, 270, 90, false).id).toBe('house')
    // Patio faces west; morning sun from the east.
    expect(patioStatus(30, 90, 270, false).id).toBe('house')
  })

  test('pergola blocks high sun but lets low sun slip underneath', () => {
    // Patio faces south, midday sun at 60° altitude.
    expect(patioStatus(60, 180, 180, true).id).toBe('pergola')
    expect(patioStatus(60, 180, 180, false).id).toBe('midday')
    // Low 15° sun gets under the canopy.
    expect(patioStatus(15, 180, 180, true).id).toBe('midday')
    expect(patioStatus(PERGOLA_BLOCK_ALT_DEG, 180, 180, true).id).toBe('pergola')
  })

  test('low sun on the patio side reads as golden hour', () => {
    expect(patioStatus(4, 100, 90, false).id).toBe('golden')
    expect(patioStatus(4, 260, 270, true).id).toBe('golden')
  })

  test('full sun splits into morning / midday / afternoon by azimuth', () => {
    expect(patioStatus(25, 110, 90, false).id).toBe('morning')
    expect(patioStatus(45, 180, 180, false).id).toBe('midday')
    expect(patioStatus(25, 250, 270, false).id).toBe('afternoon')
  })

  test('end-to-end with real Sedona sun: east patio gets morning sun, house shade by evening', () => {
    const day = seasonById('equinox').dayOfYear
    const morning = sunPosition(day, 8.5)
    const evening = sunPosition(day, 17.5)
    expect(patioStatus(morning.altitudeDeg, morning.azimuthDeg, 90, false).id).toBe('morning')
    expect(patioStatus(evening.altitudeDeg, evening.azimuthDeg, 90, false).id).toBe('house')
  })

  test('summer noon over a south patio: pergola flips full sun to shade', () => {
    const day = seasonById('summer').dayOfYear
    const noon = sunPosition(day, 12.5)
    expect(noon.altitudeDeg).toBeGreaterThan(70)
    expect(patioStatus(noon.altitudeDeg, noon.azimuthDeg, 180, false).id).toBe('midday')
    expect(patioStatus(noon.altitudeDeg, noon.azimuthDeg, 180, true).id).toBe('pergola')
  })
})

describe('camera presets', () => {
  test('exposes the four required presets', () => {
    expect(PRESET_IDS).toEqual(['overview', 'patio', 'vista', 'sunmap'])
    for (const id of PRESET_IDS) {
      const { pose, label } = CAMERA_PRESETS[id]
      expect(label.length).toBeGreaterThan(0)
      expect(pose.position.length).toBe(3)
      expect(pose.target.length).toBe(3)
    }
  })

  test('top-down sun map looks straight down from above', () => {
    const { position, target } = CAMERA_PRESETS.sunmap.pose
    expect(position[1]).toBeGreaterThan(30)
    expect(Math.abs(target[0]) + Math.abs(target[2])).toBeLessThan(1)
  })
})

describe('sky palette', () => {
  test('noon sky is brighter than night sky and sun intensity peaks high', () => {
    const night = skyState(-12)
    const noon = skyState(75)
    const lum = (c: readonly [number, number, number]) => c[0] + c[1] + c[2]
    expect(lum(noon.sky)).toBeGreaterThan(lum(night.sky))
    expect(noon.sunIntensity).toBeGreaterThan(2.5)
    expect(night.sunIntensity).toBe(0)
    expect(noon.ambient).toBeGreaterThan(night.ambient)
  })

  test('sunset (alt ≈ 2°) is warm: red channel dominates the fog color', () => {
    const dusk = skyState(2)
    expect(dusk.fog[0]).toBeGreaterThan(dusk.fog[2]) // r > b
    expect(dusk.sunColor[0]).toBeGreaterThan(0.8)
  })

  test('intensities interpolate monotonically through sunrise', () => {
    let prev = skyState(-12).sunIntensity
    for (let alt = -11; alt <= 45; alt += 2) {
      const s = skyState(alt).sunIntensity
      expect(s).toBeGreaterThanOrEqual(prev)
      prev = s
    }
  })
})
