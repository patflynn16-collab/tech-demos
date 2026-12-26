/**
 * Solar position math for Sedona, Arizona — pure functions, no Three.js
 * imports, so everything is trivially unit-testable with `bun test`.
 *
 * Uses the classic NOAA-style approximations (Cooper declination, Spencer
 * equation of time) which are within ~1° of a full ephemeris — plenty for
 * a lot-shade simulator.
 *
 * Conventions:
 * - Clock time is MST (UTC-7). Arizona never observes DST.
 * - Azimuth is compass bearing: degrees clockwise from true north
 *   (0 = N, 90 = E, 180 = S, 270 = W).
 * - Altitude is degrees above the horizon.
 */

export const SEDONA_LAT = 34.8697
export const SEDONA_LON = -111.761 // degrees east (west is negative)
export const MST_MERIDIAN = -105 // UTC-7 standard meridian, degrees east

const DEG = Math.PI / 180
const RAD = 180 / Math.PI

export interface Season {
  id: 'summer' | 'equinox' | 'winter'
  label: string
  short: string
  /** Day of year (non-leap): Jun 21 = 172, Mar 21 = 80, Dec 21 = 355. */
  dayOfYear: number
  dateLabel: string
}

export const SEASONS: readonly Season[] = [
  { id: 'summer', label: 'Summer Solstice', short: 'Summer', dayOfYear: 172, dateLabel: 'Jun 21' },
  { id: 'equinox', label: 'Spring/Fall Equinox', short: 'Equinox', dayOfYear: 80, dateLabel: 'Mar 21 / Sep 21' },
  { id: 'winter', label: 'Winter Solstice', short: 'Winter', dayOfYear: 355, dateLabel: 'Dec 21' },
]

export const SEASON_IDS = SEASONS.map((s) => s.id)

export function seasonById(id: Season['id']): Season {
  return SEASONS.find((s) => s.id === id)!
}

/** Solar declination in degrees (Cooper's formula). */
export function solarDeclination(dayOfYear: number): number {
  return 23.45 * Math.sin(DEG * ((360 / 365) * (284 + dayOfYear)))
}

/** Equation of time in minutes (Spencer's formula). */
export function equationOfTime(dayOfYear: number): number {
  const b = DEG * ((360 / 365) * (dayOfYear - 81))
  return 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b)
}

/**
 * Apparent solar time in hours for a given MST clock time at a longitude.
 * Corrects for the distance from the UTC-7 standard meridian (4 min/degree)
 * and the equation of time.
 */
export function solarTime(dayOfYear: number, clockHoursMst: number, lonDeg = SEDONA_LON): number {
  const longitudeCorrectionMin = 4 * (lonDeg - MST_MERIDIAN)
  return clockHoursMst + (longitudeCorrectionMin + equationOfTime(dayOfYear)) / 60
}

export interface SunPosition {
  /** Degrees above the horizon (negative = below). */
  altitudeDeg: number
  /** Compass bearing, degrees clockwise from true north, in [0, 360). */
  azimuthDeg: number
}

/**
 * Solar altitude + azimuth for a clock time (MST) on a day of the year.
 */
export function sunPosition(
  dayOfYear: number,
  clockHoursMst: number,
  latDeg = SEDONA_LAT,
  lonDeg = SEDONA_LON,
): SunPosition {
  const decl = DEG * solarDeclination(dayOfYear)
  const lat = DEG * latDeg
  const hourAngle = DEG * (15 * (solarTime(dayOfYear, clockHoursMst, lonDeg) - 12))

  const sinAlt =
    Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(hourAngle)
  const alt = Math.asin(Math.min(1, Math.max(-1, sinAlt)))

  // Azimuth measured from north, clockwise. Standard spherical-triangle form.
  const cosAz =
    (Math.sin(decl) - Math.sin(alt) * Math.sin(lat)) / (Math.cos(alt) * Math.cos(lat) || 1e-9)
  let az = Math.acos(Math.min(1, Math.max(-1, cosAz))) * RAD
  if (hourAngle > 0) az = 360 - az // afternoon: sun west of south

  return { altitudeDeg: alt * RAD, azimuthDeg: az % 360 }
}

/**
 * Unit direction vector *from the scene origin toward the sun* in the
 * app's world space: north = -Z, east = +X, up = +Y.
 */
export function sunDirection(pos: SunPosition): [number, number, number] {
  const alt = DEG * pos.altitudeDeg
  const az = DEG * pos.azimuthDeg
  const cosAlt = Math.cos(alt)
  return [Math.sin(az) * cosAlt, Math.sin(alt), -Math.cos(az) * cosAlt]
}

/** Scrubber range: 5:30 AM – 8:30 PM MST. */
export const TIME_MIN = 5.5
export const TIME_MAX = 20.5

/** "5:30 AM"-style label for fractional hours. */
export function formatClock(hours: number): string {
  const total = Math.round(hours * 60)
  const h24 = Math.floor(total / 60) % 24
  const m = total % 60
  const am = h24 < 12
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  return `${h12}:${m.toString().padStart(2, '0')} ${am ? 'AM' : 'PM'}`
}

/**
 * Sample the sun's arc across the scrubber range for a season — used to
 * draw the visible day-arc line in the scene. Only above-horizon points.
 */
export function sampleSunArc(
  dayOfYear: number,
  radius: number,
  steps = 48,
): Array<[number, number, number]> {
  const points: Array<[number, number, number]> = []
  for (let i = 0; i <= steps; i++) {
    const t = TIME_MIN + ((TIME_MAX - TIME_MIN) * i) / steps
    const pos = sunPosition(dayOfYear, t)
    if (pos.altitudeDeg < -2) continue
    const dir = sunDirection(pos)
    points.push([dir[0] * radius, Math.max(0.2, dir[1] * radius), dir[2] * radius])
  }
  return points
}
