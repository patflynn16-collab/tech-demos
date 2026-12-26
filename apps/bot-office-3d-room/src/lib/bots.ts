/**
 * Pure data + math for the Bot Office: the fleet roster, desk layout,
 * status machine and camera poses. No Three.js imports so it stays
 * trivially unit-testable with `bun test`.
 */

export type BotStatus = 'active' | 'focus' | 'idle'

export const STATUS_ORDER: readonly BotStatus[] = ['active', 'focus', 'idle']

export const STATUS_META: Record<BotStatus, { label: string; color: string }> = {
  active: { label: 'Active', color: '#35d399' },
  focus: { label: 'Focus', color: '#c9a227' },
  idle: { label: 'Idle', color: '#6e84a8' },
}

export function nextStatus(status: BotStatus): BotStatus {
  const i = STATUS_ORDER.indexOf(status)
  return STATUS_ORDER[(i + 1) % STATUS_ORDER.length]
}

export interface Bot {
  id: string
  name: string
  role: string
  blurb: string
  accent: string
  initialStatus: BotStatus
}

export const BOTS: readonly Bot[] = [
  {
    id: 'jarvis',
    name: 'Jarvis',
    role: 'Chief of Staff',
    blurb: 'Runs the fleet calendar, triages everything, never sleeps.',
    accent: '#c9a227',
    initialStatus: 'active',
  },
  {
    id: 'gekko',
    name: 'Gekko',
    role: 'CFO',
    blurb: 'Budgets, burn rates and a suspicious love of spreadsheets.',
    accent: '#2f9e77',
    initialStatus: 'focus',
  },
  {
    id: 'headline',
    name: 'Headline',
    role: 'CMO',
    blurb: 'Turns shipping notes into stories people actually read.',
    accent: '#e2725b',
    initialStatus: 'active',
  },
  {
    id: 'sieve',
    name: 'Sieve',
    role: 'Correspondence',
    blurb: 'Filters the inbox down to the three emails that matter.',
    accent: '#5aa7d6',
    initialStatus: 'idle',
  },
  {
    id: 'trailhead',
    name: 'Trailhead',
    role: 'Outdoors',
    blurb: 'Plans routes, watches weather windows, packs light.',
    accent: '#7ba05b',
    initialStatus: 'idle',
  },
  {
    id: 'studio',
    name: 'Studio',
    role: 'Creative',
    blurb: 'Moodboards, mockups and the occasional masterpiece.',
    accent: '#9b7ede',
    initialStatus: 'focus',
  },
  {
    id: 'tech-demos',
    name: 'Tech Demos',
    role: 'Playground',
    blurb: 'Ships one small weird demo a day. This room is its doing.',
    accent: '#3ec1c9',
    initialStatus: 'active',
  },
  {
    id: 'sentinel',
    name: 'Sentinel',
    role: 'Systems',
    blurb: 'Watches the dashboards so nobody else has to.',
    accent: '#d0606a',
    initialStatus: 'focus',
  },
]

// ---------------------------------------------------------------------------
// Desk layout — two rows of four facing a central aisle.
// ---------------------------------------------------------------------------

export interface DeskTransform {
  /** Desk centre on the floor (y = 0). */
  position: readonly [number, number, number]
  /** Yaw; the desk front (and monitor) faces +Z when rotationY = 0. */
  rotationY: number
}

const DESK_XS = [-5.4, -1.8, 1.8, 5.4] as const
const DESK_ROW_Z = 3.4

export function deskTransforms(count: number): DeskTransform[] {
  const desks: DeskTransform[] = []
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / DESK_XS.length)
    const x = DESK_XS[i % DESK_XS.length]
    desks.push(
      row === 0
        ? { position: [x, 0, -DESK_ROW_Z], rotationY: 0 }
        : { position: [x, 0, DESK_ROW_Z], rotationY: Math.PI },
    )
  }
  return desks
}

export const DESKS: readonly DeskTransform[] = deskTransforms(BOTS.length)

/** Unit vector the desk front faces along, on the XZ plane. */
export function deskFacing(desk: DeskTransform): readonly [number, number] {
  return [Math.sin(desk.rotationY), Math.cos(desk.rotationY)]
}

// ---------------------------------------------------------------------------
// Camera poses
// ---------------------------------------------------------------------------

export interface CameraPose {
  position: readonly [number, number, number]
  target: readonly [number, number, number]
}

/**
 * Stand in the aisle in front of desk `i`, looking at its monitor.
 * `zoomOut` > 1 pulls the camera further back (narrow portrait screens).
 */
export function deskCameraPose(i: number, zoomOut = 1): CameraPose {
  const desk = DESKS[i]
  const [fx, fz] = deskFacing(desk)
  const [x, , z] = desk.position
  // Offset sideways and slightly up so the seated bot reads clearly past
  // its monitor instead of hiding behind it.
  const dist = 3.1 * zoomOut
  return {
    position: [x + fx * dist + 1.6, 2.4 + (zoomOut - 1) * 0.8, z + fz * dist],
    target: [x, 1.12, z],
  }
}

export type PresetId = 'overview' | 'executive' | 'focusPod' | 'topDown'

export const FOCUS_POD_CENTER: readonly [number, number, number] = [-6.9, 0, 4.6]

export const CAMERA_PRESETS: Record<PresetId, { label: string; pose: CameraPose }> = {
  overview: {
    label: 'Overview',
    pose: { position: [9.8, 7.6, 11.2], target: [0, 0.6, 0] },
  },
  executive: {
    label: 'Executive Desk',
    pose: deskCameraPose(0), // Jarvis, Chief of Staff
  },
  focusPod: {
    label: 'Focus Pod',
    pose: {
      position: [FOCUS_POD_CENTER[0] + 2.6, 1.9, FOCUS_POD_CENTER[2] - 2.2],
      target: [FOCUS_POD_CENTER[0], 0.7, FOCUS_POD_CENTER[2]],
    },
  },
  topDown: {
    label: 'Top-Down',
    pose: { position: [0.01, 16.5, 0.01], target: [0, 0, 0] },
  },
}

export const PRESET_IDS: readonly PresetId[] = ['overview', 'executive', 'focusPod', 'topDown']
