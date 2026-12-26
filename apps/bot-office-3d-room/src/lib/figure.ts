/**
 * Pure pose math for the seated bot figures: status poses, the Fleet
 * Standup nod/flash envelope, frame-rate-independent smoothing, and the
 * instanceId → bot index picking maps. No Three.js imports so all of it
 * stays trivially unit-testable with `bun test`.
 */
import type { BotStatus } from './bots'

// ---------------------------------------------------------------------------
// Instance layout: every bot is drawn from two InstancedMeshes — one shared
// "body" mesh (lit, per-instance colours) and one shared "glow" mesh
// (unlit visor + antenna tip). Parts are laid out bot-major so picking is a
// single integer division.
// ---------------------------------------------------------------------------

export const BODY_PART = {
  pelvis: 0,
  torso: 1,
  chest: 2,
  head: 3,
  antennaStem: 4,
  thighL: 5,
  thighR: 6,
  shinL: 7,
  shinR: 8,
  footL: 9,
  footR: 10,
  upperArmL: 11,
  upperArmR: 12,
  foreArmL: 13,
  foreArmR: 14,
  handL: 15,
  handR: 16,
} as const

export const BODY_PARTS_PER_BOT = Object.keys(BODY_PART).length

export const GLOW_PART = { visor: 0, antennaTip: 1 } as const

export const GLOW_PARTS_PER_BOT = Object.keys(GLOW_PART).length

/** Which bot owns instance `instanceId` of the shared body mesh. */
export function botFromBodyInstance(instanceId: number): number {
  return Math.floor(instanceId / BODY_PARTS_PER_BOT)
}

/** Which bot owns instance `instanceId` of the shared glow mesh. */
export function botFromGlowInstance(instanceId: number): number {
  return Math.floor(instanceId / GLOW_PARTS_PER_BOT)
}

// ---------------------------------------------------------------------------
// Status poses
// ---------------------------------------------------------------------------

export interface FigurePose {
  /** Torso pitch in radians; positive leans toward the desk. */
  lean: number
  /** 0..1 typing oscillation amplitude. */
  typing: number
  /** Typing oscillation angular speed (rad/s). */
  typingSpeed: number
  /** 0 = hands at the keyboard, 1 = hands resting on the lap. */
  armRest: number
  /** 0..1 visor glow level. */
  visor: number
  /** 0..1 how much the visor level pulses around `visor`. */
  visorPulse: number
  /** Idle torso sway amplitude in radians (yaw). */
  sway: number
  /** Sway angular speed (rad/s). */
  swaySpeed: number
  /** Breathing pitch amplitude in radians. */
  breath: number
  /** Breathing angular speed (rad/s). */
  breathSpeed: number
}

export const STATUS_POSES: Record<BotStatus, FigurePose> = {
  // Upright, bright visor, lively rhythmic typing.
  active: {
    lean: 0.08,
    typing: 1,
    typingSpeed: 9,
    armRest: 0,
    visor: 1,
    visorPulse: 0.08,
    sway: 0,
    swaySpeed: 0.6,
    breath: 0.02,
    breathSpeed: 2.1,
  },
  // Leaned in, steady typing, visor pulsing with concentration.
  focus: {
    lean: 0.18,
    typing: 0.55,
    typingSpeed: 5.5,
    armRest: 0,
    visor: 0.78,
    visorPulse: 0.4,
    sway: 0,
    swaySpeed: 0.6,
    breath: 0.012,
    breathSpeed: 1.5,
  },
  // Leaned back, hands on lap, dim visor, slow gentle sway.
  idle: {
    lean: -0.14,
    typing: 0,
    typingSpeed: 0,
    armRest: 1,
    visor: 0.3,
    visorPulse: 0.08,
    sway: 0.05,
    swaySpeed: 0.8,
    breath: 0.016,
    breathSpeed: 1.1,
  },
}

/**
 * Frame-rate-independent exponential ease of `current` toward `target`.
 * Used by the frame loop to blend between status poses without React state.
 */
export function approach(current: number, target: number, dt: number, rate = 6): number {
  return current + (target - current) * (1 - Math.exp(-rate * Math.max(dt, 0)))
}

// ---------------------------------------------------------------------------
// Fleet Standup pulse
// ---------------------------------------------------------------------------

export interface StandupPulse {
  /** Celebratory head-nod pitch offset in radians. */
  nod: number
  /** 0..1 gold visor flash amount. */
  flash: number
}

/**
 * Synchronized celebratory standup beat for a normalized `progress` in
 * [0, 1]: three quick head nods under a smooth envelope plus a gold visor
 * flash. Outside the window everything is exactly zero.
 */
export function standupPulse(progress: number): StandupPulse {
  if (progress < 0 || progress > 1) return { nod: 0, flash: 0 }
  const envelope = Math.sin(Math.PI * progress)
  return {
    nod: Math.sin(progress * Math.PI * 6) * 0.22 * envelope,
    flash: envelope,
  }
}
