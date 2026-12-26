/**
 * The whole 3D chunk, lazy-loaded behind <Suspense> from App.
 *
 * Engineering notes:
 * - Everything repeated is drawn with InstancedMesh (tiles, desks, legs,
 *   chairs, monitors, beacons…) from a handful of shared unit geometries.
 *   The 8 seated bot figures add just two more InstancedMeshes (lit body
 *   parts + unlit visor/antenna glow), keeping the scene well under the
 *   < 50 draw-call target including shadow passes.
 * - useFrame loops mutate Three.js objects through refs only — no React
 *   state is ever set from the frame loop (poses, typing, nods included).
 * - Shared geometries/materials/textures are created imperatively once,
 *   marked `dispose={null}` on meshes, and explicitly disposed on unmount
 *   (CanvasTexture included).
 * - webglcontextlost/restored are handled via attachContextLossHandlers
 *   (preventDefault on loss) and surfaced to the HUD overlay.
 */
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { OrbitControls, PerformanceMonitor } from '@react-three/drei'
import * as THREE from 'three'
import { useEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react'
import {
  BOTS,
  CAMERA_PRESETS,
  DESKS,
  FOCUS_POD_CENTER,
  STATUS_META,
  type BotStatus,
  type CameraPose,
} from '@/lib/bots'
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
} from '@/lib/figure'
import { attachContextLossHandlers } from '@/lib/context-loss'

// ---------------------------------------------------------------------------
// Public types shared with App (type-only imports keep the chunk lazy)
// ---------------------------------------------------------------------------

export interface FxChannel {
  pulseRequested: boolean
  pulseStart: number
}

export interface SceneApi {
  loseContext: () => void
  restoreContext: () => void
}

export interface SceneProps {
  theme: 'day' | 'night'
  statuses: readonly BotStatus[]
  selected: number | null
  cameraGoal: { pose: CameraPose; seq: number }
  fxRef: RefObject<FxChannel>
  statsRef: RefObject<HTMLSpanElement | null>
  onApiReady: (api: SceneApi) => void
  onSelectDesk: (index: number | null) => void
  onContextLost: () => void
  onContextRestored: () => void
}

// ---------------------------------------------------------------------------
// Static instance layout
// ---------------------------------------------------------------------------

interface Inst {
  p: readonly [number, number, number]
  ry?: number
  s: readonly [number, number, number]
  c?: string
}

const PULSE_DURATION = 2.4
const GOLD = '#c9a227'

function buildStatic() {
  const tiles: Inst[] = []
  for (let ix = 0; ix < 18; ix++) {
    for (let iz = 0; iz < 13; iz++) {
      const x = ix - 8.5
      const z = iz - 6
      tiles.push({
        p: [x, -0.04, z],
        s: [0.97, 0.08, 0.97],
        c: (ix + iz) % 2 === 0 ? '#0b1f3a' : '#0e2342',
      })
    }
  }

  const painted: Inst[] = [
    // Ground slab under the tiles so seams read as dark grout, not sky bleed
    { p: [0, -0.1, 0], s: [18.4, 0.12, 13.4], c: '#081427' },
    // Walls (navy)
    { p: [0, 2.2, -6.65], s: [18.6, 4.4, 0.3], c: '#13254a' },
    { p: [-9.15, 2.2, 0], s: [0.3, 4.4, 13.6], c: '#13254a' },
    { p: [9.15, 2.2, 0], s: [0.3, 4.4, 13.6], c: '#13254a' },
    // Aisle rug + gold-toned border
    { p: [0, 0.006, 0], s: [8.6, 0.022, 3.4], c: '#8f7620' },
    { p: [0, 0.014, 0], s: [8.2, 0.024, 3.0], c: '#1d3460' },
  ]

  const gold: Inst[] = [
    // Wainscot strips
    { p: [0, 0.9, -6.48], s: [18.3, 0.06, 0.04] },
    { p: [-8.98, 0.9, 0], s: [0.04, 0.06, 13.5] },
    { p: [8.98, 0.9, 0], s: [0.04, 0.06, 13.5] },
  ]

  const windows: Inst[] = []
  for (const wx of [-4.5, 0, 4.5]) {
    windows.push({ p: [wx, 2.35, -6.49], s: [2.8, 1.8, 1] })
    gold.push({ p: [wx, 3.3, -6.47], s: [3.0, 0.1, 0.08] })
    gold.push({ p: [wx, 1.4, -6.47], s: [3.0, 0.1, 0.08] })
    gold.push({ p: [wx - 1.45, 2.35, -6.47], s: [0.1, 2.0, 0.08] })
    gold.push({ p: [wx + 1.45, 2.35, -6.47], s: [0.1, 2.0, 0.08] })
  }

  const wood: Inst[] = []
  const dark: Inst[] = []
  const glass: Inst[] = []
  const screens: Inst[] = []
  const cylinders: Inst[] = []
  const beaconPos: Array<readonly [number, number, number]> = []

  DESKS.forEach((desk, i) => {
    const ry = desk.rotationY
    const f = [Math.sin(ry), Math.cos(ry)] as const
    const r = [Math.cos(ry), -Math.sin(ry)] as const
    const at = (fwd: number, right: number, y: number): [number, number, number] => [
      desk.position[0] + f[0] * fwd + r[0] * right,
      y,
      desk.position[2] + f[1] * fwd + r[1] * right,
    ]
    const accent = BOTS[i].accent
    const fabric =
      '#' + new THREE.Color(accent).lerp(new THREE.Color('#1d3460'), 0.45).getHexString()

    // Desk top (clickable — instanceId === desk index)
    wood.push({ p: at(0, 0, 0.765), ry, s: [2.3, 0.07, 1.05] })
    // Gold trim on the aisle-facing edge
    gold.push({ p: at(0.5, 0, 0.79), ry, s: [2.3, 0.035, 0.05] })
    // Legs
    for (const fwd of [-0.44, 0.44])
      for (const right of [-1.06, 1.06])
        dark.push({ p: at(fwd, right, 0.36), ry, s: [0.07, 0.72, 0.07] })
    // Glass privacy divider behind the chair (sits behind the seated bot so
    // its typing arms reach the desk without clipping through the pane)
    glass.push({ p: at(-1.95, 0, 1.05), ry, s: [2.2, 0.9, 0.04] })
    // Monitor: base, neck, body + emissive screen facing the aisle
    dark.push({ p: at(0.1, 0, 0.84), ry, s: [0.34, 0.03, 0.22] })
    dark.push({ p: at(0.08, 0, 0.95), ry, s: [0.05, 0.22, 0.05] })
    dark.push({ p: at(0.12, 0, 1.28), ry, s: [0.98, 0.58, 0.06] })
    screens.push({ p: at(0.155, 0, 1.28), ry, s: [0.9, 0.5, 1], c: accent })
    // Keyboard + mug
    dark.push({ p: at(-0.25, 0, 0.805), ry, s: [0.62, 0.025, 0.22] })
    cylinders.push({ p: at(-0.15, 0.75, 0.865), s: [0.12, 0.13, 0.12], c: '#e9dfc8' })
    // Chair (wall side), fabric tinted with the bot accent
    painted.push({ p: at(-1.25, 0, 0.47), ry, s: [0.52, 0.07, 0.5], c: fabric })
    painted.push({ p: at(-1.49, 0, 0.8), ry, s: [0.52, 0.55, 0.06], c: fabric })
    cylinders.push({ p: at(-1.25, 0, 0.25), s: [0.09, 0.42, 0.09], c: '#1b2331' })
    cylinders.push({ p: at(-1.25, 0, 0.035), s: [0.46, 0.05, 0.46], c: '#1b2331' })
    // Status beacon post + orb anchor
    cylinders.push({ p: at(-0.45, 1.0, 0.95), s: [0.05, 0.3, 0.05], c: '#1b2331' })
    beaconPos.push(at(-0.45, 1.0, 1.16))
  })

  // Sideboard along the back wall
  wood.push({ p: [0, 0.42, -6.2], s: [4.4, 0.84, 0.5] })

  // Focus pod: armchair, side table, lamp
  const pod = FOCUS_POD_CENTER
  const chairPos: readonly [number, number] = [pod[0] - 0.5, pod[2] + 0.6]
  const dir = Math.atan2(0 - chairPos[0], 0 - chairPos[1]) // face room centre
  const cf = [Math.sin(dir), Math.cos(dir)] as const
  const cr = [Math.cos(dir), -Math.sin(dir)] as const
  const cAt = (fwd: number, right: number, y: number): [number, number, number] => [
    chairPos[0] + cf[0] * fwd + cr[0] * right,
    y,
    chairPos[1] + cf[1] * fwd + cr[1] * right,
  ]
  painted.push({ p: cAt(0, 0, 0.36), ry: dir, s: [0.85, 0.3, 0.8], c: '#7a4f33' })
  painted.push({ p: cAt(-0.42, 0, 0.72), ry: dir, s: [0.85, 0.8, 0.18], c: '#7a4f33' })
  painted.push({ p: cAt(0, -0.45, 0.58), ry: dir, s: [0.14, 0.44, 0.8], c: '#6b4129' })
  painted.push({ p: cAt(0, 0.45, 0.58), ry: dir, s: [0.14, 0.44, 0.8], c: '#6b4129' })
  cylinders.push({ p: [pod[0] + 1.0, 0.26, pod[2] + 1.1], s: [0.52, 0.52, 0.52], c: '#a97c50' })
  gold.push({ p: [pod[0] + 0.9, 0.8, pod[2] - 0.8], s: [0.05, 1.6, 0.05] })

  // Plants
  const plantSpots: Array<readonly [number, number]> = [
    [-8.3, -5.6],
    [8.3, -5.6],
    [8.3, 5.8],
    [pod[0] - 1.2, pod[2] - 1.3],
  ]
  const foliage: Inst[] = []
  const greens = ['#3f6e46', '#4f8153', '#35593c']
  plantSpots.forEach(([px, pz], pi) => {
    cylinders.push({ p: [px, 0.3, pz], s: [0.56, 0.6, 0.56], c: '#9c5f3f' })
    greens.forEach((g, gi) => {
      const a = pi * 2.1 + gi * 2.4
      foliage.push({
        p: [px + Math.cos(a) * 0.16, 0.95 + gi * 0.22, pz + Math.sin(a) * 0.16],
        s: [0.55 - gi * 0.1, 0.6 - gi * 0.08, 0.55 - gi * 0.1],
        c: g,
      })
    })
  })

  return { tiles, painted, gold, windows, wood, dark, glass, screens, cylinders, foliage, beaconPos }
}

const STATIC = buildStatic()

const tmpObj = new THREE.Object3D()
const tmpColor = new THREE.Color()
const goldColor = new THREE.Color(GOLD)

function applyInstances(mesh: THREE.InstancedMesh | null, insts: Inst[]) {
  if (!mesh) return
  insts.forEach((inst, i) => {
    tmpObj.position.set(inst.p[0], inst.p[1], inst.p[2])
    tmpObj.rotation.set(0, inst.ry ?? 0, 0)
    tmpObj.scale.set(inst.s[0], inst.s[1], inst.s[2])
    tmpObj.updateMatrix()
    mesh.setMatrixAt(i, tmpObj.matrix)
    if (inst.c) mesh.setColorAt(i, tmpColor.set(inst.c))
  })
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.computeBoundingSphere()
}

// ---------------------------------------------------------------------------
// Procedural wood texture (imperative ⇒ explicitly disposed)
// ---------------------------------------------------------------------------

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function createWoodTexture(): THREE.CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#b98a5a'
  ctx.fillRect(0, 0, size, size)
  const rand = mulberry32(42)
  for (let x = 0; x < size; x += 2) {
    const shade = 0.82 + rand() * 0.3
    const wobble = Math.sin(x * 0.11) * 8
    ctx.fillStyle = `rgb(${Math.round(185 * shade)}, ${Math.round(138 * shade)}, ${Math.round(
      90 * shade,
    )})`
    ctx.fillRect(x, 0, 2, size)
    if (rand() > 0.9) {
      ctx.fillStyle = 'rgba(88, 56, 30, 0.35)'
      ctx.fillRect(x, (wobble + size / 2 + rand() * 90) % size, 1.5, 14 + rand() * 40)
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

// ---------------------------------------------------------------------------
// Inside-canvas helper components
// ---------------------------------------------------------------------------

function ContextGuard({
  onLost,
  onRestored,
}: {
  onLost: () => void
  onRestored: () => void
}) {
  const gl = useThree((s) => s.gl)
  useEffect(
    () => attachContextLossHandlers(gl.domElement, { onLost, onRestored }),
    [gl, onLost, onRestored],
  )
  return null
}

function StatsWriter({ statsRef }: { statsRef: RefObject<HTMLSpanElement | null> }) {
  const gl = useThree((s) => s.gl)
  const acc = useRef({ last: 0, frames: 0 })
  useEffect(() => {
    // Intentional Three.js renderer mutation: with autoReset off, gl.info
    // keeps the full previous-frame counters so we can report real draw
    // calls (shadow passes included); we reset manually each frame below.
    // oxlint-disable-next-line react/immutability
    gl.info.autoReset = false
    return () => {
      // oxlint-disable-next-line react/immutability
      gl.info.autoReset = true
    }
  }, [gl])
  useFrame(({ clock }) => {
    const a = acc.current
    a.frames++
    const t = clock.elapsedTime
    // gl.info holds the previous frame's counters (autoReset off).
    const calls = gl.info.render.calls
    if (t - a.last >= 0.5) {
      const fps = Math.round(a.frames / (t - a.last))
      a.frames = 0
      a.last = t
      const el = statsRef.current
      if (el) el.textContent = `DPR ${gl.getPixelRatio().toFixed(2)} · ${calls} draws · ${fps} fps`
    }
    gl.info.reset()
  })
  return null
}

function CameraRig({ goal }: { goal: { pose: CameraPose; seq: number } }) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls> | null>(null)
  const active = useRef(false)
  const toPos = useRef(new THREE.Vector3())
  const toTarget = useRef(new THREE.Vector3())

  useEffect(() => {
    toPos.current.set(goal.pose.position[0], goal.pose.position[1], goal.pose.position[2])
    toTarget.current.set(goal.pose.target[0], goal.pose.target[1], goal.pose.target[2])
    active.current = true
  }, [goal])

  useFrame(({ camera }, delta) => {
    const controls = controlsRef.current
    if (!controls || !active.current) return
    const k = 1 - Math.exp(-4.2 * Math.min(delta, 0.1))
    camera.position.lerp(toPos.current, k)
    controls.target.lerp(toTarget.current, k)
    controls.update()
    if (
      camera.position.distanceToSquared(toPos.current) < 0.0006 &&
      controls.target.distanceToSquared(toTarget.current) < 0.0006
    ) {
      active.current = false
    }
  })

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={1.6}
      maxDistance={26}
      maxPolarAngle={Math.PI / 2.04}
      onStart={() => {
        active.current = false
      }}
    />
  )
}

// ---------------------------------------------------------------------------
// Seated bot figures — all 8 bots drawn with exactly 2 InstancedMeshes
// (one lit body mesh with per-instance colours, one unlit glow mesh for
// visors + antenna tips). Every pose is written in useFrame via refs only.
// ---------------------------------------------------------------------------

/** Bot root on the floor, centred slightly forward on the chair seat. */
const SEAT_FWD = -1.1

const SEATS = DESKS.map((desk) => ({
  x: desk.position[0] + Math.sin(desk.rotationY) * SEAT_FWD,
  z: desk.position[2] + Math.cos(desk.rotationY) * SEAT_FWD,
  ry: desk.rotationY,
}))

// Bot-local space: x = right, y = up, z = toward the desk/monitor.
const FIG = {
  hip: { y: 0.66, z: -0.04 }, // lean pivot
  pelvis: { c: [0, 0.58, -0.02], s: [0.36, 0.16, 0.34] },
  // Offsets from the hip pivot (rotate with `lean`)
  torso: { o: [0, 0.27, 0.01], s: [0.44, 0.5, 0.28] },
  chest: { o: [0, 0.28, 0.16], s: [0.2, 0.2, 0.03] },
  neck: { o: [0, 0.55, 0.0] },
  shoulder: { x: 0.27, o: [0.42, 0.01] },
  // Offsets from the neck pivot (rotate with `lean + nod`)
  head: { o: [0, 0.17, 0.02], s: [0.3, 0.26, 0.28] },
  visor: { o: [0, 0.19, 0.16], s: [0.22, 0.1, 0.02] },
  antennaStem: { o: [0, 0.36, 0.02], s: [0.03, 0.16, 0.03] },
  antennaTip: { o: [0, 0.47, 0.02], s: [0.07, 0.07, 0.07] },
  // Limb segments
  upperArm: { len: 0.36, s: [0.1, 0.36, 0.1] },
  foreArm: { len: 0.4, s: [0.09, 0.4, 0.09] },
  hand: { s: [0.1, 0.07, 0.15] },
  // Arm swing angles (radians from straight-down, positive = forward)
  armKeyboard: { upper: 0.42, fore: 1.55 },
  armLap: { upper: 0.22, fore: 0.95 },
  // Static lower body (local-space centres)
  thigh: { c: [0.12, 0.56, 0.2], s: [0.14, 0.13, 0.42] },
  shin: { c: [0.12, 0.26, 0.38], s: [0.13, 0.48, 0.13] },
  foot: { c: [0.12, 0.04, 0.47], s: [0.12, 0.08, 0.22] },
} as const

/** Per-part plating colours; the torso is tinted with the bot's accent. */
function bodyPartColor(part: number, accent: string, out: THREE.Color): THREE.Color {
  switch (part) {
    case BODY_PART.torso:
      return out.set('#31415f').lerp(tmpColor2.set(accent), 0.25)
    case BODY_PART.chest:
      return out.set(accent)
    case BODY_PART.head:
      return out.set('#3b4e73')
    case BODY_PART.pelvis:
    case BODY_PART.thighL:
    case BODY_PART.thighR:
      return out.set('#263450')
    case BODY_PART.upperArmL:
    case BODY_PART.upperArmR:
    case BODY_PART.foreArmL:
    case BODY_PART.foreArmR:
      return out.set('#2b3a57')
    case BODY_PART.footL:
    case BODY_PART.footR:
      return out.set('#1a2336')
    default: // antenna stem, shins, hands — dark joints
      return out.set('#222c40')
  }
}

const tmpColor2 = new THREE.Color()
const ANIM_SLOTS = 6 // lean, typing, armRest, visor, sway, typingPhase

function SeatedBots({
  geometry,
  statusesRef,
  fxRef,
  onSelectDesk,
}: {
  geometry: THREE.BoxGeometry
  statusesRef: RefObject<readonly BotStatus[]>
  fxRef: RefObject<FxChannel>
  onSelectDesk: (index: number | null) => void
}) {
  const materials = useMemo(
    () => ({
      body: new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.35 }),
      glow: new THREE.MeshBasicMaterial({ toneMapped: false }),
    }),
    [],
  )
  useEffect(() => {
    return () => {
      materials.body.dispose()
      materials.glow.dispose()
    }
  }, [materials])

  const bodyRef = useRef<THREE.InstancedMesh | null>(null)
  const glowRef = useRef<THREE.InstancedMesh | null>(null)
  // Smoothed per-bot pose channels, eased toward the status targets each
  // frame (refs only — never React state).
  const animRef = useRef<Float32Array | null>(null)

  useFrame(({ clock }, delta) => {
    const body = bodyRef.current
    const glow = glowRef.current
    if (!body || !glow) return
    const t = clock.elapsedTime
    const dt = Math.min(delta, 0.1)
    const statuses = statusesRef.current

    let anim = animRef.current
    if (!anim) {
      // Seed smoothing channels at their targets so bots mount in-pose.
      anim = new Float32Array(BOTS.length * ANIM_SLOTS)
      for (let i = 0; i < BOTS.length; i++) {
        const pose = STATUS_POSES[statuses[i]]
        anim.set([pose.lean, pose.typing, pose.armRest, pose.visor, pose.sway, 0], i * ANIM_SLOTS)
      }
      animRef.current = anim
    }

    const pulse = standupPulse((t - fxRef.current.pulseStart) / PULSE_DURATION)

    for (let i = 0; i < BOTS.length; i++) {
      const pose = STATUS_POSES[statuses[i]]
      const k = i * ANIM_SLOTS
      const lean0 = (anim[k] = approach(anim[k], pose.lean, dt))
      const typing = (anim[k + 1] = approach(anim[k + 1], pose.typing, dt))
      const rest = (anim[k + 2] = approach(anim[k + 2], pose.armRest, dt))
      const visor = (anim[k + 3] = approach(anim[k + 3], pose.visor, dt, 8))
      const swayAmp = (anim[k + 4] = approach(anim[k + 4], pose.sway, dt))
      const typingPhase = (anim[k + 5] += pose.typingSpeed * dt)

      const seat = SEATS[i]
      const phi = seat.ry
      const yawUpper = phi + swayAmp * Math.sin(t * pose.swaySpeed + i * 1.3)
      const breath = pose.breath * Math.sin(t * pose.breathSpeed + i * 0.9)
      const lean = lean0 + breath
      const headPitch = lean + pulse.nod
      const base = i * BODY_PARTS_PER_BOT

      // Local → world placement for one instance of `mesh`.
      const put = (
        mesh: THREE.InstancedMesh,
        index: number,
        lx: number,
        ly: number,
        lz: number,
        pitch: number,
        yaw: number,
        s: readonly [number, number, number],
      ) => {
        tmpObj.position.set(
          seat.x + lx * Math.cos(yaw) + lz * Math.sin(yaw),
          ly,
          seat.z - lx * Math.sin(yaw) + lz * Math.cos(yaw),
        )
        tmpObj.rotation.set(pitch, yaw, 0, 'YXZ')
        tmpObj.scale.set(s[0], s[1], s[2])
        tmpObj.updateMatrix()
        mesh.setMatrixAt(index, tmpObj.matrix)
      }

      // Static lower body (follows the chair, not the lean).
      put(body, base + BODY_PART.pelvis, ...(FIG.pelvis.c as [number, number, number]), 0, phi, FIG.pelvis.s)
      for (const side of [-1, 1] as const) {
        const tIdx = side < 0 ? BODY_PART.thighL : BODY_PART.thighR
        const sIdx = side < 0 ? BODY_PART.shinL : BODY_PART.shinR
        const fIdx = side < 0 ? BODY_PART.footL : BODY_PART.footR
        put(body, base + tIdx, FIG.thigh.c[0] * side, FIG.thigh.c[1], FIG.thigh.c[2], 0, phi, FIG.thigh.s)
        put(body, base + sIdx, FIG.shin.c[0] * side, FIG.shin.c[1], FIG.shin.c[2], 0, phi, FIG.shin.s)
        put(body, base + fIdx, FIG.foot.c[0] * side, FIG.foot.c[1], FIG.foot.c[2], 0, phi, FIG.foot.s)
      }

      // Upper body rotates about the hip pivot by `lean`.
      const cosL = Math.cos(lean)
      const sinL = Math.sin(lean)
      const leanY = (oy: number, oz: number) => FIG.hip.y + oy * cosL - oz * sinL
      const leanZ = (oy: number, oz: number) => FIG.hip.z + oy * sinL + oz * cosL

      put(
        body,
        base + BODY_PART.torso,
        FIG.torso.o[0],
        leanY(FIG.torso.o[1], FIG.torso.o[2]),
        leanZ(FIG.torso.o[1], FIG.torso.o[2]),
        lean,
        yawUpper,
        FIG.torso.s,
      )
      put(
        body,
        base + BODY_PART.chest,
        FIG.chest.o[0],
        leanY(FIG.chest.o[1], FIG.chest.o[2]),
        leanZ(FIG.chest.o[1], FIG.chest.o[2]),
        lean,
        yawUpper,
        FIG.chest.s,
      )

      // Head group nods about the neck pivot (lean + standup nod).
      const neckY = leanY(FIG.neck.o[1], 0)
      const neckZ = leanZ(FIG.neck.o[1], 0)
      const cosH = Math.cos(headPitch)
      const sinH = Math.sin(headPitch)
      const headAt = (
        mesh: THREE.InstancedMesh,
        index: number,
        o: readonly [number, number, number],
        s: readonly [number, number, number],
      ) =>
        put(
          mesh,
          index,
          o[0],
          neckY + o[1] * cosH - o[2] * sinH,
          neckZ + o[1] * sinH + o[2] * cosH,
          headPitch,
          yawUpper,
          s,
        )
      headAt(body, base + BODY_PART.head, FIG.head.o, FIG.head.s)
      headAt(body, base + BODY_PART.antennaStem, FIG.antennaStem.o, FIG.antennaStem.s)
      headAt(glow, i * GLOW_PARTS_PER_BOT + GLOW_PART.visor, FIG.visor.o, FIG.visor.s)
      headAt(glow, i * GLOW_PARTS_PER_BOT + GLOW_PART.antennaTip, FIG.antennaTip.o, FIG.antennaTip.s)

      // Arms: blend keyboard ↔ lap swing angles, add the typing rhythm.
      const shoulderY = leanY(FIG.shoulder.o[0], FIG.shoulder.o[1])
      const shoulderZ = leanZ(FIG.shoulder.o[0], FIG.shoulder.o[1])
      for (const side of [-1, 1] as const) {
        const sx = FIG.shoulder.x * side
        const beat = Math.sin(typingPhase + (side < 0 ? 0 : Math.PI)) * typing
        const aU =
          lean + FIG.armKeyboard.upper + (FIG.armLap.upper - FIG.armKeyboard.upper) * rest + beat * 0.05
        const aF =
          lean + FIG.armKeyboard.fore + (FIG.armLap.fore - FIG.armKeyboard.fore) * rest + beat * 0.14
        const elbowY = shoulderY - Math.cos(aU) * FIG.upperArm.len
        const elbowZ = shoulderZ + Math.sin(aU) * FIG.upperArm.len
        const uIdx = side < 0 ? BODY_PART.upperArmL : BODY_PART.upperArmR
        const fIdx = side < 0 ? BODY_PART.foreArmL : BODY_PART.foreArmR
        const hIdx = side < 0 ? BODY_PART.handL : BODY_PART.handR
        put(body, base + uIdx, sx, (shoulderY + elbowY) / 2, (shoulderZ + elbowZ) / 2, -aU, yawUpper, FIG.upperArm.s)
        put(
          body,
          base + fIdx,
          sx,
          elbowY - (Math.cos(aF) * FIG.foreArm.len) / 2,
          elbowZ + (Math.sin(aF) * FIG.foreArm.len) / 2,
          -aF,
          yawUpper,
          FIG.foreArm.s,
        )
        put(
          body,
          base + hIdx,
          sx,
          elbowY - Math.cos(aF) * (FIG.foreArm.len + 0.05),
          elbowZ + Math.sin(aF) * (FIG.foreArm.len + 0.05),
          -(aF - Math.PI / 2) * 0.35,
          yawUpper,
          FIG.hand.s,
        )
      }

      // Visor + antenna glow: status level, focus pulse, gold standup flash.
      const level = Math.min(
        1.2,
        Math.max(0.12, visor + pose.visorPulse * 0.5 * Math.sin(t * 3.1 + i * 0.8)),
      )
      tmpColor.set(BOTS[i].accent).multiplyScalar(0.3 + 0.9 * level)
      if (pulse.flash > 0) tmpColor.lerp(goldColor, pulse.flash * 0.85)
      glow.setColorAt(i * GLOW_PARTS_PER_BOT + GLOW_PART.visor, tmpColor)
      glow.setColorAt(i * GLOW_PARTS_PER_BOT + GLOW_PART.antennaTip, tmpColor.multiplyScalar(0.9))
    }

    body.instanceMatrix.needsUpdate = true
    glow.instanceMatrix.needsUpdate = true
    if (glow.instanceColor) glow.instanceColor.needsUpdate = true
  })

  const pickBot = (e: ThreeEvent<MouseEvent>, toBot: (instanceId: number) => number) => {
    e.stopPropagation()
    if (e.instanceId === undefined) return
    const bot = toBot(e.instanceId)
    if (bot >= 0 && bot < BOTS.length) onSelectDesk(bot)
  }
  const hoverOn = () => {
    document.body.style.cursor = 'pointer'
  }
  const hoverOff = () => {
    document.body.style.cursor = ''
  }

  return (
    <group>
      {/* Lit plating: pelvis, torso, head, limbs — per-instance colours */}
      <instancedMesh
        ref={(mesh) => {
          bodyRef.current = mesh
          if (mesh) {
            for (let i = 0; i < BOTS.length; i++)
              for (let p = 0; p < BODY_PARTS_PER_BOT; p++)
                mesh.setColorAt(i * BODY_PARTS_PER_BOT + p, bodyPartColor(p, BOTS[i].accent, tmpColor))
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
          }
        }}
        args={[geometry, materials.body, BOTS.length * BODY_PARTS_PER_BOT]}
        onClick={(e) => pickBot(e, botFromBodyInstance)}
        onPointerOver={hoverOn}
        onPointerOut={hoverOff}
        castShadow
        frustumCulled={false}
        dispose={null}
      />
      {/* Unlit glow: visors + antenna tips, coloured every frame */}
      <instancedMesh
        ref={glowRef}
        args={[geometry, materials.glow, BOTS.length * GLOW_PARTS_PER_BOT]}
        onClick={(e) => pickBot(e, botFromGlowInstance)}
        onPointerOver={hoverOn}
        onPointerOut={hoverOff}
        frustumCulled={false}
        dispose={null}
      />
    </group>
  )
}

// ---------------------------------------------------------------------------
// The office itself
// ---------------------------------------------------------------------------

function Office({
  theme,
  statuses,
  selected,
  fxRef,
  onSelectDesk,
}: Pick<SceneProps, 'theme' | 'statuses' | 'selected' | 'fxRef' | 'onSelectDesk'>) {
  const night = theme === 'night'

  // Shared GPU assets, created once and disposed explicitly on unmount.
  const assets = useMemo(() => {
    const box = new THREE.BoxGeometry(1, 1, 1)
    const cylinder = new THREE.CylinderGeometry(0.5, 0.5, 1, 20)
    const sphere = new THREE.SphereGeometry(0.5, 20, 16)
    const plane = new THREE.PlaneGeometry(1, 1)
    const torus = new THREE.TorusGeometry(1, 0.035, 10, 64)
    const ring = new THREE.RingGeometry(0.9, 1, 48)
    const woodTexture = createWoodTexture()
    const materials = {
      tile: new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.1 }),
      painted: new THREE.MeshStandardMaterial({ roughness: 0.9 }),
      gold: new THREE.MeshStandardMaterial({ color: GOLD, roughness: 0.3, metalness: 0.85 }),
      wood: new THREE.MeshStandardMaterial({ map: woodTexture, roughness: 0.6, metalness: 0.05 }),
      dark: new THREE.MeshStandardMaterial({ color: '#232c3b', roughness: 0.55, metalness: 0.4 }),
      glass: new THREE.MeshPhysicalMaterial({
        color: '#bcd3e8',
        transparent: true,
        opacity: 0.22,
        roughness: 0.12,
        metalness: 0,
        depthWrite: false,
      }),
      screen: new THREE.MeshBasicMaterial({ toneMapped: false }),
      windowSky: new THREE.MeshBasicMaterial({ toneMapped: false }),
      cylinder: new THREE.MeshStandardMaterial({ roughness: 0.7 }),
      foliage: new THREE.MeshStandardMaterial({ roughness: 0.9 }),
      beacon: new THREE.MeshBasicMaterial({ toneMapped: false }),
      ringGold: new THREE.MeshBasicMaterial({
        color: GOLD,
        transparent: true,
        opacity: 0.9,
        toneMapped: false,
      }),
      pulse: new THREE.MeshBasicMaterial({
        color: GOLD,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
      lampShade: new THREE.MeshBasicMaterial({ color: '#e7c768', toneMapped: false }),
    }
    return { box, cylinder, sphere, plane, torus, ring, woodTexture, materials }
  }, [])

  useEffect(() => {
    return () => {
      // Explicit GPU disposal of every imperatively created asset.
      assets.box.dispose()
      assets.cylinder.dispose()
      assets.sphere.dispose()
      assets.plane.dispose()
      assets.torus.dispose()
      assets.ring.dispose()
      for (const material of Object.values(assets.materials)) material.dispose()
      assets.woodTexture.dispose() // texture disposed separately from its material
    }
  }, [assets])

  const beaconRef = useRef<THREE.InstancedMesh | null>(null)
  const selectionRef = useRef<THREE.Mesh | null>(null)
  const pulseRef = useRef<THREE.Mesh | null>(null)
  const statusesRef = useRef(statuses)
  useEffect(() => {
    statusesRef.current = statuses
  }, [statuses])

  // Theme-dependent colour on a shared material — mutate, don't recreate.
  useEffect(() => {
    assets.materials.windowSky.color.set(night ? '#16294d' : '#d8ecff')
  }, [assets, night])

  // Move the selection ring when the selection changes (not per-frame state).
  useEffect(() => {
    const ring = selectionRef.current
    if (!ring) return
    if (selected === null) {
      ring.visible = false
      return
    }
    const desk = DESKS[selected]
    ring.position.set(desk.position[0], 0.05, desk.position[2])
    ring.visible = true
  }, [selected])

  // Per-frame animation: beacons, selection ring, standup pulse.
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    const fx = fxRef.current
    if (fx.pulseRequested) {
      fx.pulseRequested = false
      fx.pulseStart = t
    }
    const progress = (t - fx.pulseStart) / PULSE_DURATION

    const beacons = beaconRef.current
    if (beacons) {
      for (let i = 0; i < BOTS.length; i++) {
        const status = statusesRef.current[i]
        const pos = STATIC.beaconPos[i]
        let scale = 0.16
        if (status === 'active') scale += Math.sin(t * 3.2 + i * 1.7) * 0.028
        else if (status === 'focus') scale += Math.sin(t * 1.2 + i) * 0.012 - 0.01
        else scale = 0.13
        let flash = 0
        if (progress >= 0 && progress <= 1) {
          const wavefront = progress * 17
          const dist = Math.hypot(pos[0], pos[2])
          flash = Math.max(0, 1 - Math.abs(dist - wavefront) / 1.8)
          scale += flash * 0.12
        }
        tmpObj.position.set(pos[0], pos[1], pos[2])
        tmpObj.rotation.set(0, 0, 0)
        tmpObj.scale.setScalar(scale)
        tmpObj.updateMatrix()
        beacons.setMatrixAt(i, tmpObj.matrix)
        tmpColor.set(STATUS_META[status].color)
        if (flash > 0) tmpColor.lerp(goldColor, flash * 0.9)
        beacons.setColorAt(i, tmpColor)
      }
      beacons.instanceMatrix.needsUpdate = true
      if (beacons.instanceColor) beacons.instanceColor.needsUpdate = true
    }

    const ring = selectionRef.current
    if (ring && ring.visible) {
      ring.rotation.set(-Math.PI / 2, 0, t * 0.9)
      const m = ring.material as THREE.MeshBasicMaterial
      m.opacity = 0.7 + Math.sin(t * 4) * 0.25
    }

    const pulse = pulseRef.current
    if (pulse) {
      if (progress >= 0 && progress <= 1) {
        pulse.visible = true
        const s = 0.5 + progress * 17
        pulse.scale.set(s, s, 1)
        ;(pulse.material as THREE.MeshBasicMaterial).opacity = (1 - progress) * 0.5
      } else {
        pulse.visible = false
      }
    }
  })

  const handleDeskClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (e.instanceId !== undefined && e.instanceId < BOTS.length) onSelectDesk(e.instanceId)
  }
  const handleDeskOver = (e: ThreeEvent<PointerEvent>) => {
    if (e.instanceId !== undefined && e.instanceId < BOTS.length)
      document.body.style.cursor = 'pointer'
  }
  const handleDeskOut = () => {
    document.body.style.cursor = ''
  }

  const m = assets.materials

  return (
    <group>
      {/* Lighting rig */}
      <hemisphereLight
        intensity={night ? 0.22 : 0.75}
        color={night ? '#24355c' : '#e8f0fb'}
        groundColor={night ? '#0a0f1c' : '#46506a'}
      />
      <ambientLight intensity={night ? 0.12 : 0.42} />
      <directionalLight
        position={[8, 12, 7]}
        intensity={night ? 0.35 : 2.3}
        color={night ? '#9db4e8' : '#ffe7c4'}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-13}
        shadow-camera-right={13}
        shadow-camera-top={13}
        shadow-camera-bottom={-13}
        shadow-camera-far={40}
        shadow-bias={-0.0004}
      />
      {night && (
        <>
          <pointLight position={[0, 4.4, 0]} intensity={60} distance={22} decay={1.8} color="#ffc46b" />
          <pointLight
            position={[FOCUS_POD_CENTER[0] + 0.9, 1.5, FOCUS_POD_CENTER[2] - 0.8]}
            intensity={10}
            distance={8}
            decay={1.8}
            color="#ffcf7a"
          />
        </>
      )}

      {/* Floor tiles */}
      <instancedMesh
        args={[assets.box, m.tile, STATIC.tiles.length]}
        ref={(mesh) => applyInstances(mesh, STATIC.tiles)}
        receiveShadow
        dispose={null}
      />
      {/* Walls, rug, chairs, pod furniture */}
      <instancedMesh
        args={[assets.box, m.painted, STATIC.painted.length]}
        ref={(mesh) => applyInstances(mesh, STATIC.painted)}
        castShadow
        receiveShadow
        dispose={null}
      />
      {/* Gold accents: wainscots, window frames, desk trims, lamp stem */}
      <instancedMesh
        args={[assets.box, m.gold, STATIC.gold.length]}
        ref={(mesh) => applyInstances(mesh, STATIC.gold)}
        dispose={null}
      />
      {/* Window sky panels */}
      <instancedMesh
        args={[assets.plane, m.windowSky, STATIC.windows.length]}
        ref={(mesh) => applyInstances(mesh, STATIC.windows)}
        dispose={null}
      />
      {/* Desk tops + sideboard (wood). Clickable: instanceId < 8 is a desk. */}
      <instancedMesh
        args={[assets.box, m.wood, STATIC.wood.length]}
        ref={(mesh) => applyInstances(mesh, STATIC.wood)}
        onClick={handleDeskClick}
        onPointerOver={handleDeskOver}
        onPointerOut={handleDeskOut}
        castShadow
        receiveShadow
        dispose={null}
      />
      {/* Legs, monitor bodies, keyboards */}
      <instancedMesh
        args={[assets.box, m.dark, STATIC.dark.length]}
        ref={(mesh) => applyInstances(mesh, STATIC.dark)}
        castShadow
        dispose={null}
      />
      {/* Glass privacy panels */}
      <instancedMesh
        args={[assets.box, m.glass, STATIC.glass.length]}
        ref={(mesh) => applyInstances(mesh, STATIC.glass)}
        dispose={null}
      />
      {/* Monitor screens (accent-coloured, emissive-style). Clickable. */}
      <instancedMesh
        args={[assets.plane, m.screen, STATIC.screens.length]}
        ref={(mesh) => applyInstances(mesh, STATIC.screens)}
        onClick={handleDeskClick}
        onPointerOver={handleDeskOver}
        onPointerOut={handleDeskOut}
        dispose={null}
      />
      {/* Chair hardware, mugs, beacon posts, plant pots, pod table */}
      <instancedMesh
        args={[assets.cylinder, m.cylinder, STATIC.cylinders.length]}
        ref={(mesh) => applyInstances(mesh, STATIC.cylinders)}
        castShadow
        dispose={null}
      />
      {/* Plant foliage */}
      <instancedMesh
        args={[assets.sphere, m.foliage, STATIC.foliage.length]}
        ref={(mesh) => applyInstances(mesh, STATIC.foliage)}
        castShadow
        dispose={null}
      />
      {/* Seated bot figures (clickable, status-animated, standup-aware) */}
      <SeatedBots
        geometry={assets.box}
        statusesRef={statusesRef}
        fxRef={fxRef}
        onSelectDesk={onSelectDesk}
      />
      {/* Status beacons — animated per-frame via refs only */}
      <instancedMesh
        args={[assets.sphere, m.beacon, BOTS.length]}
        ref={(mesh) => {
          beaconRef.current = mesh
          // Matrices only; colors are written every frame by the loop above.
          if (mesh) {
            applyInstances(
              mesh,
              STATIC.beaconPos.map((p) => ({ p, s: [0.16, 0.16, 0.16] as const, c: GOLD })),
            )
          }
        }}
        frustumCulled={false}
        dispose={null}
      />
      {/* Focus pod rug */}
      <mesh
        geometry={assets.cylinder}
        material={m.painted}
        position={[FOCUS_POD_CENTER[0], 0.012, FOCUS_POD_CENTER[2]]}
        scale={[3.4, 0.024, 3.4]}
        receiveShadow
        dispose={null}
      />
      {/* Pod lamp shade */}
      <mesh
        geometry={assets.cylinder}
        material={m.lampShade}
        position={[FOCUS_POD_CENTER[0] + 0.9, 1.62, FOCUS_POD_CENTER[2] - 0.8]}
        scale={[0.42, 0.26, 0.42]}
        dispose={null}
      />
      {/* Selection ring */}
      <mesh
        ref={selectionRef}
        geometry={assets.torus}
        material={m.ringGold}
        visible={false}
        scale={[1.7, 1.7, 1.7]}
        rotation={[-Math.PI / 2, 0, 0]}
        dispose={null}
      />
      {/* Fleet standup pulse ring */}
      <mesh
        ref={pulseRef}
        geometry={assets.ring}
        material={m.pulse}
        visible={false}
        position={[0, 0.03, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        dispose={null}
      />
    </group>
  )
}

// ---------------------------------------------------------------------------
// Canvas wrapper (default export, lazy-loaded)
// ---------------------------------------------------------------------------

export default function SceneCanvas(props: SceneProps) {
  // dpr=[1, 2] clamps devicePixelRatio; PerformanceMonitor steps the upper
  // bound down on sustained slow frames (phones) and back up when healthy.
  const [dpr, setDpr] = useState<[number, number]>([1, 2])
  const night = props.theme === 'night'
  const bg = night ? '#060c18' : '#dfe7f2'

  return (
    <Canvas
      shadows="soft"
      dpr={dpr}
      camera={{ position: [...CAMERA_PRESETS.overview.pose.position], fov: 45, near: 0.1, far: 80 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        props.onApiReady({
          loseContext: () => gl.forceContextLoss(),
          restoreContext: () => gl.forceContextRestore(),
        })
      }}
      onPointerMissed={() => props.onSelectDesk(null)}
      className="touch-none"
    >
      <color attach="background" args={[bg]} />
      <fog attach="fog" args={[bg, night ? 20 : 26, night ? 44 : 52]} />
      <PerformanceMonitor
        onDecline={() => setDpr([1, 1.25])}
        onIncline={() => setDpr([1, 2])}
        flipflops={3}
        onFallback={() => setDpr([1, 1])}
      />
      <ContextGuard onLost={props.onContextLost} onRestored={props.onContextRestored} />
      <StatsWriter statsRef={props.statsRef} />
      <CameraRig goal={props.cameraGoal} />
      <Office
        theme={props.theme}
        statuses={props.statuses}
        selected={props.selected}
        fxRef={props.fxRef}
        onSelectDesk={props.onSelectDesk}
      />
    </Canvas>
  )
}
