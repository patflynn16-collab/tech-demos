/**
 * Pure data + logic for the lot: orientation presets, the patio sun/shade
 * classifier, camera presets and the time-of-day sky palette. No Three.js
 * imports — everything here runs under `bun test`.
 */

const DEG = Math.PI / 180

// ---------------------------------------------------------------------------
// Lot orientation
// ---------------------------------------------------------------------------

export interface Orientation {
  id: 'north' | 'east' | 'south' | 'west'
  label: string
  /** Compass bearing the patio faces, degrees clockwise from north. */
  bearingDeg: number
}

export const ORIENTATIONS: readonly Orientation[] = [
  { id: 'north', label: 'Patio N', bearingDeg: 0 },
  { id: 'east', label: 'Patio E', bearingDeg: 90 },
  { id: 'south', label: 'Patio S', bearingDeg: 180 },
  { id: 'west', label: 'Patio W', bearingDeg: 270 },
]

export function orientationById(id: Orientation['id']): Orientation {
  return ORIENTATIONS.find((o) => o.id === id)!
}

/**
 * Y rotation (radians) for the lot group so its local +X (patio side)
 * points at the given compass bearing. World axes: north = -Z, east = +X.
 */
export function lotRotationY(bearingDeg: number): number {
  return (90 - bearingDeg) * DEG
}

// ---------------------------------------------------------------------------
// Patio sun/shade classifier
// ---------------------------------------------------------------------------

export interface PatioStatus {
  id: 'night' | 'house' | 'golden' | 'pergola' | 'morning' | 'midday' | 'afternoon'
  label: string
  /** Short qualifier shown under the label. */
  detail: string
}

/** Readout dot color per status. */
export const STATUS_COLORS: Record<PatioStatus['id'], string> = {
  night: '#475089',
  house: '#8a7b9c',
  golden: '#e07a4a',
  pergola: '#5a8a5e',
  morning: '#e8b23a',
  midday: '#f2a51f',
  afternoon: '#e08a2e',
}

/** Wrap an angle difference into [-180, 180]. */
export function wrapDeg(deg: number): number {
  return ((deg + 540) % 360) - 180
}

/** Pergola slats block direct sun once it is this high. */
export const PERGOLA_BLOCK_ALT_DEG = 32

/**
 * Estimate the patio's direct-sun state. The single-story house sits behind
 * the patio, so sun arriving from the house side (more than 90° off the
 * patio's facing bearing) leaves the patio in building shade; a pergola
 * canopy blocks steep sun from above.
 */
export function patioStatus(
  altitudeDeg: number,
  azimuthDeg: number,
  patioBearingDeg: number,
  pergola: boolean,
): PatioStatus {
  if (altitudeDeg <= 0) {
    return { id: 'night', label: 'Sun Below Horizon', detail: 'Twilight / night — no direct sun' }
  }
  const offAxis = Math.abs(wrapDeg(azimuthDeg - patioBearingDeg))
  if (offAxis > 90) {
    return { id: 'house', label: 'House-Shaded Patio', detail: 'Sun is behind the home' }
  }
  if (pergola && altitudeDeg >= PERGOLA_BLOCK_ALT_DEG) {
    return { id: 'pergola', label: 'Pergola Shaded', detail: 'Canopy blocks the high sun' }
  }
  if (altitudeDeg < 8) {
    return { id: 'golden', label: 'Golden Hour', detail: 'Long red-rock shadows' }
  }
  if (azimuthDeg < 135) {
    return { id: 'morning', label: 'Full Morning Sun', detail: 'Direct sun from the east' }
  }
  if (azimuthDeg <= 225) {
    return { id: 'midday', label: 'Full Midday Sun', detail: 'High desert sun' }
  }
  return { id: 'afternoon', label: 'Full Afternoon Sun', detail: 'Direct sun from the west' }
}

// ---------------------------------------------------------------------------
// Camera presets
// ---------------------------------------------------------------------------

export interface CameraPose {
  position: readonly [number, number, number]
  target: readonly [number, number, number]
}

export type PresetId = 'overview' | 'patio' | 'vista' | 'sunmap'

export const CAMERA_PRESETS: Record<PresetId, { label: string; pose: CameraPose }> = {
  overview: {
    label: 'Lot Overview',
    pose: { position: [16, 11, 17], target: [0, 0.8, 0] },
  },
  patio: {
    label: 'Patio View',
    pose: { position: [11.5, 2.4, 7.5], target: [2.5, 1.4, -1] },
  },
  vista: {
    label: 'Red-Rock Vista',
    pose: { position: [-3, 2.6, 13], target: [18, 9, -55] },
  },
  sunmap: {
    label: 'Top-Down Sun Map',
    pose: { position: [0, 46, 0.01], target: [0, 0, 0] },
  },
}

export const PRESET_IDS = Object.keys(CAMERA_PRESETS) as PresetId[]

// ---------------------------------------------------------------------------
// Sky / lighting palette
// ---------------------------------------------------------------------------

export type Rgb = readonly [number, number, number]

function hex(h: string): Rgb {
  const n = parseInt(h.slice(1), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

export interface SkyState {
  sky: Rgb
  fog: Rgb
  sunColor: Rgb
  /** Directional sun light intensity. */
  sunIntensity: number
  /** Hemisphere/ambient fill intensity. */
  ambient: number
}

interface Stop {
  alt: number
  sky: Rgb
  fog: Rgb
  sun: Rgb
  sunI: number
  amb: number
}

/** Key lighting stops by solar altitude (degrees). */
const STOPS: readonly Stop[] = [
  { alt: -12, sky: hex('#0b1026'), fog: hex('#141a33'), sun: hex('#1a2038'), sunI: 0, amb: 0.16 },
  { alt: -4, sky: hex('#252a4e'), fog: hex('#4a3a55'), sun: hex('#b06a4a'), sunI: 0.12, amb: 0.22 },
  { alt: 0, sky: hex('#5d4a6e'), fog: hex('#b06a56'), sun: hex('#ff7f3f'), sunI: 0.7, amb: 0.3 },
  { alt: 8, sky: hex('#9c7a9e'), fog: hex('#e8926a'), sun: hex('#ffa04d'), sunI: 1.9, amb: 0.42 },
  { alt: 22, sky: hex('#7fb4e6'), fog: hex('#e8c29a'), sun: hex('#ffd9a0'), sunI: 2.7, amb: 0.55 },
  { alt: 45, sky: hex('#67a9ea'), fog: hex('#dfd2b8'), sun: hex('#fff1d6'), sunI: 3.2, amb: 0.66 },
  { alt: 80, sky: hex('#5aa2ec'), fog: hex('#e4dac4'), sun: hex('#fff7e8'), sunI: 3.4, amb: 0.7 },
]

/** Interpolated sky/lighting state for a solar altitude. */
export function skyState(altitudeDeg: number): SkyState {
  let lo = STOPS[0]
  let hi = STOPS[STOPS.length - 1]
  for (let i = 0; i < STOPS.length - 1; i++) {
    if (altitudeDeg >= STOPS[i].alt && altitudeDeg <= STOPS[i + 1].alt) {
      lo = STOPS[i]
      hi = STOPS[i + 1]
      break
    }
  }
  const t =
    altitudeDeg <= lo.alt ? 0 : altitudeDeg >= hi.alt ? 1 : (altitudeDeg - lo.alt) / (hi.alt - lo.alt)
  return {
    sky: mix(lo.sky, hi.sky, t),
    fog: mix(lo.fog, hi.fog, t),
    sunColor: mix(lo.sun, hi.sun, t),
    sunIntensity: lo.sunI + (hi.sunI - lo.sunI) * t,
    ambient: lo.amb + (hi.amb - lo.amb) * t,
  }
}
