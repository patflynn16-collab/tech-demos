/**
 * Unit tests for the Sedona solar position math (34.8697° N, 111.761° W, MST).
 *
 * Reference values: at solar noon, altitude = 90° − |lat − declination|.
 *   Summer solstice declination ≈ +23.45° → noon alt ≈ 78.6°
 *   Equinox declination ≈ 0°             → noon alt ≈ 55.1°
 *   Winter solstice declination ≈ −23.45° → noon alt ≈ 31.7°
 * Sedona's solar noon is ~12:25–12:40 MST depending on the equation of time.
 */
import { describe, expect, test } from 'bun:test'
import {
  SEASONS,
  SEDONA_LAT,
  TIME_MAX,
  TIME_MIN,
  equationOfTime,
  formatClock,
  sampleSunArc,
  seasonById,
  solarDeclination,
  solarTime,
  sunDirection,
  sunPosition,
} from '../src/lib/solar'

const SUMMER = seasonById('summer').dayOfYear
const EQUINOX = seasonById('equinox').dayOfYear
const WINTER = seasonById('winter').dayOfYear

/** Clock time (MST) of solar noon for a day, via the solar-time correction. */
function solarNoonClock(dayOfYear: number): number {
  // solarTime is clock + correction; invert for solarTime = 12.
  return 12 - (solarTime(dayOfYear, 0) - 0)
}

describe('declination & equation of time', () => {
  test('declination peaks near +23.45° at the summer solstice', () => {
    expect(solarDeclination(SUMMER)).toBeGreaterThan(23.2)
    expect(solarDeclination(SUMMER)).toBeLessThanOrEqual(23.45 + 0.01)
  })

  test('declination bottoms near −23.45° at the winter solstice', () => {
    expect(solarDeclination(WINTER)).toBeLessThan(-23.2)
    expect(solarDeclination(WINTER)).toBeGreaterThanOrEqual(-23.45 - 0.01)
  })

  test('declination is near zero at the equinox', () => {
    expect(Math.abs(solarDeclination(EQUINOX))).toBeLessThan(1.2)
  })

  test('equation of time stays within its known ±17 minute envelope', () => {
    for (let day = 1; day <= 365; day += 3) {
      expect(Math.abs(equationOfTime(day))).toBeLessThan(17)
    }
  })
})

describe('sun position over Sedona', () => {
  test.each([
    ['summer', SUMMER, 78.6],
    ['equinox', EQUINOX, 55.1],
    ['winter', WINTER, 31.7],
  ])('solar-noon altitude on the %s day matches the reference value', (_name, day, expected) => {
    const noon = solarNoonClock(day)
    const { altitudeDeg } = sunPosition(day, noon)
    expect(Math.abs(altitudeDeg - expected)).toBeLessThan(1.5)
  })

  test('azimuth is ~180° (due south) at solar noon', () => {
    for (const season of SEASONS) {
      const noon = solarNoonClock(season.dayOfYear)
      const { azimuthDeg } = sunPosition(season.dayOfYear, noon)
      expect(Math.abs(azimuthDeg - 180)).toBeLessThan(2.5)
    }
  })

  test('sun rises in the east and sets in the west', () => {
    const morning = sunPosition(EQUINOX, 7.5)
    const evening = sunPosition(EQUINOX, 17.5)
    expect(morning.azimuthDeg).toBeGreaterThan(45)
    expect(morning.azimuthDeg).toBeLessThan(135)
    expect(evening.azimuthDeg).toBeGreaterThan(225)
    expect(evening.azimuthDeg).toBeLessThan(315)
  })

  test('altitude climbs through the morning and falls through the afternoon', () => {
    const noon = solarNoonClock(SUMMER)
    let prev = sunPosition(SUMMER, 6).altitudeDeg
    for (let t = 7; t < noon; t += 1) {
      const alt = sunPosition(SUMMER, t).altitudeDeg
      expect(alt).toBeGreaterThan(prev)
      prev = alt
    }
    prev = sunPosition(SUMMER, noon).altitudeDeg
    for (let t = Math.ceil(noon) + 1; t <= 20; t += 1) {
      const alt = sunPosition(SUMMER, t).altitudeDeg
      expect(alt).toBeLessThan(prev)
      prev = alt
    }
  })

  test('winter noon sun is far lower than summer noon sun (shadow story)', () => {
    const summerNoon = sunPosition(SUMMER, solarNoonClock(SUMMER)).altitudeDeg
    const winterNoon = sunPosition(WINTER, solarNoonClock(WINTER)).altitudeDeg
    expect(summerNoon - winterNoon).toBeGreaterThan(40)
  })

  test('sun is below the horizon before winter sunrise and after winter sunset', () => {
    expect(sunPosition(WINTER, 6).altitudeDeg).toBeLessThan(0)
    expect(sunPosition(WINTER, 19).altitudeDeg).toBeLessThan(0)
    // …but up at winter midday.
    expect(sunPosition(WINTER, 12).altitudeDeg).toBeGreaterThan(25)
  })

  test('latitude constant matches the spec (34.8697° N)', () => {
    expect(SEDONA_LAT).toBeCloseTo(34.8697, 4)
  })
})

describe('sun direction vector (north = −Z, east = +X, up = +Y)', () => {
  test('morning sun direction points east and up', () => {
    const dir = sunDirection(sunPosition(EQUINOX, 8))
    expect(dir[0]).toBeGreaterThan(0) // east
    expect(dir[1]).toBeGreaterThan(0) // above horizon
  })

  test('noon sun direction points south and is nearly unit length', () => {
    const dir = sunDirection(sunPosition(EQUINOX, solarNoonClock(EQUINOX)))
    expect(dir[2]).toBeGreaterThan(0) // south = +Z
    const len = Math.hypot(dir[0], dir[1], dir[2])
    expect(Math.abs(len - 1)).toBeLessThan(1e-9)
  })

  test('evening sun direction points west', () => {
    const dir = sunDirection(sunPosition(EQUINOX, 18))
    expect(dir[0]).toBeLessThan(0)
  })
})

describe('clock + arc helpers', () => {
  test('formats scrubber endpoints as 5:30 AM and 8:30 PM', () => {
    expect(formatClock(TIME_MIN)).toBe('5:30 AM')
    expect(formatClock(TIME_MAX)).toBe('8:30 PM')
    expect(formatClock(12)).toBe('12:00 PM')
    expect(formatClock(12.25)).toBe('12:15 PM')
  })

  test('sun arc sampling returns above-horizon points within the radius', () => {
    for (const season of SEASONS) {
      const points = sampleSunArc(season.dayOfYear, 60)
      expect(points.length).toBeGreaterThan(10)
      for (const [x, y, z] of points) {
        expect(y).toBeGreaterThan(0)
        expect(Math.hypot(x, y, z)).toBeLessThanOrEqual(60.5)
      }
    }
  })

  test('the winter arc is shorter and lower than the summer arc', () => {
    const summer = sampleSunArc(SUMMER, 60)
    const winter = sampleSunArc(WINTER, 60)
    expect(winter.length).toBeLessThan(summer.length)
    const maxY = (pts: Array<[number, number, number]>) => Math.max(...pts.map((p) => p[1]))
    expect(maxY(winter)).toBeLessThan(maxY(summer) * 0.6)
  })
})
