/**
 * The whole 3D chunk, lazy-loaded behind <Suspense> from App.
 *
 * Engineering notes:
 * - Everything repeated is drawn with InstancedMesh (mesa strata, boulders,
 *   agave leaves, saguaro segments, house/patio boxes, pergola slats…) from
 *   a handful of shared unit geometries — well under the 50-draw-call target
 *   including shadow passes.
 * - The sun sweep, sky palette, shadow light and HUD readout all update in
 *   useFrame by mutating Three.js objects / DOM refs only — no React state
 *   is ever set from the frame loop.
 * - Shared geometries/materials/textures are created imperatively once,
 *   marked `dispose={null}` on meshes, and explicitly disposed on unmount
 *   (CanvasTextures disposed separately from their materials).
 * - webglcontextlost/restored are handled via attachContextLossHandlers
 *   (preventDefault on loss) and surfaced to the HUD overlay.
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, PerformanceMonitor } from '@react-three/drei'
import * as THREE from 'three'
import { useEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react'
import {
  CAMERA_PRESETS,
  STATUS_COLORS,
  patioStatus,
  skyState,
  type CameraPose,
} from '@/lib/lot'
import {
  TIME_MAX,
  TIME_MIN,
  formatClock,
  sampleSunArc,
  sunDirection,
  sunPosition,
} from '@/lib/solar'
import { attachContextLossHandlers } from '@/lib/context-loss'

// ---------------------------------------------------------------------------
// Public types shared with App (type-only imports keep the chunk lazy)
// ---------------------------------------------------------------------------

/** Mutable channel App writes and the frame loop reads — never React state. */
export interface SunChannel {
  timeHours: number
  playing: boolean
  dayOfYear: number
  /** Compass bearing the patio faces. */
  bearingDeg: number
  pergola: boolean
}

/** DOM refs the frame loop writes the live readout into. */
export interface ReadoutRefs {
  time: RefObject<HTMLElement | null>
  alt: RefObject<HTMLElement | null>
  az: RefObject<HTMLElement | null>
  status: RefObject<HTMLElement | null>
  detail: RefObject<HTMLElement | null>
  dot: RefObject<HTMLElement | null>
  scrubber: RefObject<HTMLInputElement | null>
}

export interface SceneApi {
  loseContext: () => void
  restoreContext: () => void
}

export interface SceneProps {
  channel: RefObject<SunChannel>
  readout: ReadoutRefs
  statsRef: RefObject<HTMLSpanElement | null>
  cameraGoal: { pose: CameraPose; seq: number }
  seasonDay: number
  lotRotationY: number
  pergola: boolean
  onApiReady: (api: SceneApi) => void
  onContextLost: () => void
  onContextRestored: () => void
}

// ---------------------------------------------------------------------------
// Static instance layout
// ---------------------------------------------------------------------------

interface Inst {
  p: readonly [number, number, number]
  rx?: number
  ry?: number
  rz?: number
  s: readonly [number, number, number]
  c?: string
}

const SUN_DIST = 78
const ARC_RADIUS = 78
const PLAY_SPEED = 1.15 // sim hours per real second while playing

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

const STRATA_COLORS = ['#8e3b22', '#a34a2b', '#b85c33', '#c9763f', '#d98e4a']

/** Procedural red-rock mesas & buttes: stacked, banded rocky cylinders. */
function buildMesas(): Inst[] {
  const out: Inst[] = []
  const rand = mulberry32(7)
  // [bearingDeg, distance, base radius, height, layers, taper, elongation]
  // taper ~0.3 = flat-topped mesa, ~0.6 = steeper butte.
  const buttes: Array<[number, number, number, number, number, number, number]> = [
    [338, 96, 26, 17, 6, 0.34, 1.6],
    [12, 84, 13, 12, 5, 0.55, 1.1],
    [38, 92, 20, 15, 6, 0.42, 1.3],
    [62, 102, 16, 11, 5, 0.3, 1.8],
    [88, 112, 24, 13, 5, 0.32, 1.7],
    [115, 118, 14, 8, 4, 0.28, 1.5],
    [288, 108, 12, 9, 4, 0.5, 1.2],
    [205, 132, 30, 9, 4, 0.26, 1.9],
    [250, 126, 18, 7, 3, 0.3, 1.6],
  ]
  for (const [bearing, dist, radius, height, layers, taper, elong] of buttes) {
    const a = (bearing * Math.PI) / 180
    const cx = Math.sin(a) * dist
    const cz = -Math.cos(a) * dist
    // Elongate across the line of sight so silhouettes read as long mesas.
    const ry = a + Math.PI / 2 + (rand() - 0.5) * 0.3
    let y = 0
    for (let i = 0; i < layers; i++) {
      const t = i / layers
      const layerH = (height / layers) * (1.25 - t * 0.5)
      // Stepped, mostly-vertical profile: radius eases in near the top only.
      const r = radius * (1 - t * t * taper) * (0.95 + rand() * 0.1)
      out.push({
        p: [cx + (rand() - 0.5) * 1.5, y + layerH / 2, cz + (rand() - 0.5) * 1.5],
        ry,
        s: [r * 2 * elong, layerH, r * 2],
        c: STRATA_COLORS[(i + Math.floor(rand() * 2)) % STRATA_COLORS.length],
      })
      y += layerH
    }
    // Rim-rock cap crowning the wide mesas
    if (radius > 15) {
      const capR = radius * (1 - taper) * 0.92
      out.push({
        p: [cx, y + 1.1, cz],
        ry,
        s: [capR * 2 * elong, 2.2, capR * 2],
        c: '#8e3b22',
      })
    }
  }
  // A few thin spires (Cathedral-Rock-ish silhouettes) to the NE
  const spires: Array<[number, number]> = [
    [30, 74],
    [46, 80],
    [54, 86],
  ]
  spires.forEach(([bearing, dist], i) => {
    const a = (bearing * Math.PI) / 180
    const cx = Math.sin(a) * dist
    const cz = -Math.cos(a) * dist
    let y = 0
    for (let l = 0; l < 4; l++) {
      const h = 4.2 - l * 0.6
      const r = (3.4 - l * 0.7) * (0.9 + rand() * 0.2)
      out.push({
        p: [cx, y + h / 2, cz],
        ry: rand() * Math.PI,
        s: [r * 2, h, r * 2],
        c: STRATA_COLORS[(l + i) % STRATA_COLORS.length],
      })
      y += h
    }
  })
  return out
}

function buildBoulders(): Inst[] {
  const out: Inst[] = []
  const rand = mulberry32(21)
  const shades = ['#9c4a2c', '#b06038', '#8a5a40', '#c07a50']
  for (let i = 0; i < 44; i++) {
    const a = rand() * Math.PI * 2
    const d = 15 + rand() * 46
    const s = 0.3 + rand() * rand() * 1.6
    out.push({
      p: [Math.sin(a) * d, s * 0.32, Math.cos(a) * d],
      ry: rand() * Math.PI,
      s: [s, s * (0.55 + rand() * 0.4), s],
      c: shades[Math.floor(rand() * shades.length)],
    })
  }
  return out
}

/** Agave rosettes: a ring of tilted cones per plant + a center bud. */
function buildAgave(): Inst[] {
  const out: Inst[] = []
  const rand = mulberry32(33)
  const greens = ['#7ca98b', '#6b9a7a', '#86b297']
  for (let plant = 0; plant < 12; plant++) {
    const a = rand() * Math.PI * 2
    const d = 13.5 + rand() * 34
    const px = Math.sin(a) * d
    const pz = Math.cos(a) * d
    const size = 0.75 + rand() * 0.6
    const leaves = 8
    for (let l = 0; l < leaves; l++) {
      const la = (l / leaves) * Math.PI * 2 + rand() * 0.4
      out.push({
        p: [px + Math.sin(la) * 0.3 * size, 0.34 * size, pz + Math.cos(la) * 0.3 * size],
        rx: Math.cos(la) * 1.0,
        ry: 0,
        rz: -Math.sin(la) * 1.0,
        s: [0.22 * size, 1.15 * size, 0.22 * size],
        c: greens[(plant + l) % greens.length],
      })
    }
    out.push({ p: [px, 0.5 * size, pz], s: [0.2 * size, 0.9 * size, 0.2 * size], c: '#86b297' })
  }
  return out
}

/** Saguaros: trunk + two arms (riser + horizontal connector) per cactus. */
function buildSaguaros(): Inst[] {
  const out: Inst[] = []
  const rand = mulberry32(55)
  const greens = ['#5a7d4a', '#668a52', '#4f7042']
  for (let i = 0; i < 8; i++) {
    const a = rand() * Math.PI * 2
    const d = 17 + rand() * 38
    const px = Math.sin(a) * d
    const pz = Math.cos(a) * d
    const h = 3.4 + rand() * 1.8
    const c = greens[i % greens.length]
    out.push({ p: [px, h / 2, pz], s: [0.62, h, 0.62], c })
    const arms = rand() > 0.3 ? 2 : 1
    for (let arm = 0; arm < arms; arm++) {
      const side = arm === 0 ? 1 : -1
      const ay = h * (0.42 + rand() * 0.2)
      out.push({
        p: [px + side * 0.62, ay, pz],
        rz: Math.PI / 2,
        s: [0.34, 0.8, 0.34],
        c,
      })
      out.push({
        p: [px + side * 0.95, ay + 0.75, pz],
        s: [0.38, 1.5 + rand() * 0.8, 0.38],
        c,
      })
    }
  }
  return out
}

/** House, patio, furniture, lot pad — everything box-shaped on the lot. */
function buildLotBoxes(): Inst[] {
  return [
    // Dirt lot pad (rotates with the lot so orientation reads on the ground)
    { p: [-0.5, 0.012, 0], s: [21, 0.024, 17], c: '#c08055' },
    // Main single-story volume
    { p: [-2.8, 1.52, 0], s: [8.2, 3.0, 7.4], c: '#ead9bd' },
    // Entry / accent volume (terracotta)
    { p: [-5.1, 1.82, -2.7], s: [3.0, 3.6, 3.2], c: '#c2552e' },
    // Flat roofs with slight overhang
    { p: [-2.8, 3.1, 0], s: [8.7, 0.16, 7.9], c: '#6b4130' },
    { p: [-5.1, 3.7, -2.7], s: [3.4, 0.16, 3.6], c: '#6b4130' },
    // Door on the patio side
    { p: [1.33, 1.05, 1.6], s: [0.08, 2.1, 1.1], c: '#5a3622' },
    // Patio slab
    { p: [4.6, 0.08, 0], s: [6.8, 0.16, 6.4], c: '#d9bfa0' },
    // Low seat wall on the patio's far edge
    { p: [7.9, 0.32, 0], s: [0.4, 0.64, 6.4], c: '#c9916b' },
    // Patio chairs (two simple seats + backs)
    { p: [4.0, 0.5, -1.5], ry: 0.5, s: [0.8, 0.12, 0.8], c: '#8a4a2e' },
    { p: [3.7, 0.86, -1.8], ry: 0.5, s: [0.8, 0.8, 0.12], c: '#8a4a2e' },
    { p: [4.0, 0.5, 1.5], ry: -0.5, s: [0.8, 0.12, 0.8], c: '#8a4a2e' },
    { p: [3.7, 0.86, 1.8], ry: -0.5, s: [0.8, 0.8, 0.12], c: '#8a4a2e' },
    // Driveway pad on the far side
    { p: [-8.6, 0.03, 2.8], s: [3.6, 0.06, 3.4], c: '#b99779' },
  ]
}

/** Pergola: posts, perimeter beams and a roof of shade slats. */
function buildPergola(): Inst[] {
  const out: Inst[] = []
  for (const x of [2.3, 6.9])
    for (const z of [-2.7, 2.7]) out.push({ p: [x, 1.32, z], s: [0.2, 2.64, 0.2], c: '#6b4a32' })
  for (const x of [2.3, 6.9]) out.push({ p: [x, 2.72, 0], s: [0.24, 0.2, 5.9], c: '#6b4a32' })
  for (const z of [-2.7, 2.7]) out.push({ p: [4.6, 2.72, z], s: [5.1, 0.2, 0.24], c: '#6b4a32' })
  // Shade slats across the top — the actual shadow casters
  const slats = 11
  for (let i = 0; i < slats; i++) {
    const z = -2.7 + (5.4 * i) / (slats - 1)
    out.push({ p: [4.6, 2.92, z], s: [5.3, 0.07, 0.3], c: '#7a5639' })
  }
  return out
}

/** Window glass planes on the patio-facing wall (rotated to face +X). */
function buildWindows(): Inst[] {
  return [
    { p: [1.42, 1.7, -1.6], ry: Math.PI / 2, s: [2.6, 1.7, 1] },
    { p: [1.42, 1.7, 3.0], ry: Math.PI / 2, s: [0.9, 1.7, 1] },
    { p: [-5.1, 1.9, -1.05], ry: 0, s: [1.0, 1.9, 1] },
  ]
}

/** Cylindrical props: patio table, pots, trunks for the front-yard tree. */
function buildCylinders(): Inst[] {
  return [
    { p: [4.9, 0.42, 0], s: [0.14, 0.84, 0.14], c: '#54291a' },
    { p: [4.9, 0.86, 0], s: [1.5, 0.08, 1.5], c: '#8a4a2e' },
    // Pots flanking the door
    { p: [1.7, 0.3, 2.5], s: [0.5, 0.6, 0.5], c: '#b85c33' },
    { p: [1.7, 0.3, 0.7], s: [0.5, 0.6, 0.5], c: '#b85c33' },
  ]
}

const STATIC = {
  mesas: buildMesas(),
  boulders: buildBoulders(),
  agave: buildAgave(),
  saguaros: buildSaguaros(),
  lotBoxes: buildLotBoxes(),
  pergola: buildPergola(),
  windows: buildWindows(),
  cylinders: buildCylinders(),
}

const tmpObj = new THREE.Object3D()
const tmpColor = new THREE.Color()

function applyInstances(mesh: THREE.InstancedMesh | null, insts: Inst[]) {
  if (!mesh) return
  insts.forEach((inst, i) => {
    tmpObj.position.set(inst.p[0], inst.p[1], inst.p[2])
    tmpObj.rotation.set(inst.rx ?? 0, inst.ry ?? 0, inst.rz ?? 0)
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
// Procedural textures (imperative ⇒ explicitly disposed)
// ---------------------------------------------------------------------------

function createDirtTexture(): THREE.CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#c07a50'
  ctx.fillRect(0, 0, size, size)
  const rand = mulberry32(99)
  for (let i = 0; i < 2600; i++) {
    const shade = rand()
    ctx.fillStyle =
      shade > 0.75
        ? 'rgba(138, 74, 46, 0.5)'
        : shade > 0.5
          ? 'rgba(217, 142, 74, 0.4)'
          : 'rgba(158, 90, 52, 0.35)'
    ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 2.2, 1 + rand() * 2.2)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(26, 26)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function createCompassTexture(): THREE.CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const c = size / 2
  ctx.clearRect(0, 0, size, size)
  ctx.strokeStyle = '#3b1d10'
  ctx.lineWidth = 7
  ctx.beginPath()
  ctx.arc(c, c, 104, 0, Math.PI * 2)
  ctx.stroke()
  ctx.lineWidth = 3
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2
    const r1 = i % 4 === 0 ? 82 : 94
    ctx.beginPath()
    ctx.moveTo(c + Math.sin(a) * r1, c - Math.cos(a) * r1)
    ctx.lineTo(c + Math.sin(a) * 104, c - Math.cos(a) * 104)
    ctx.stroke()
  }
  // Needle pointing north
  ctx.fillStyle = '#c2552e'
  ctx.beginPath()
  ctx.moveTo(c, c - 78)
  ctx.lineTo(c - 16, c + 18)
  ctx.lineTo(c + 16, c + 18)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#3b1d10'
  ctx.font = 'bold 40px ui-sans-serif, system-ui'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#c2552e'
  ctx.fillText('N', c, 26)
  ctx.fillStyle = '#3b1d10'
  ctx.fillText('E', size - 26, c)
  ctx.fillText('S', c, size - 24)
  ctx.fillText('W', 26, c)
  const texture = new THREE.CanvasTexture(canvas)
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
      minDistance={2.5}
      maxDistance={120}
      maxPolarAngle={Math.PI / 2.06}
      onStart={() => {
        active.current = false
      }}
    />
  )
}

/** Sun day-arc line, rebuilt when the season changes. */
function SunArc({ dayOfYear }: { dayOfYear: number }) {
  const line = useMemo(() => {
    const material = new THREE.LineBasicMaterial({
      color: '#ffd9a0',
      transparent: true,
      opacity: 0.55,
    })
    return new THREE.Line(new THREE.BufferGeometry(), material)
  }, [])

  useEffect(() => {
    const points = sampleSunArc(dayOfYear, ARC_RADIUS, 64).map(
      ([x, y, z]) => new THREE.Vector3(x, y, z),
    )
    line.geometry.setFromPoints(points)
    line.geometry.computeBoundingSphere()
  }, [line, dayOfYear])

  useEffect(() => {
    return () => {
      // Explicit disposal of the imperatively created line GPU assets.
      line.geometry.dispose()
      ;(line.material as THREE.Material).dispose()
    }
  }, [line])

  return <primitive object={line} />
}

interface SunRigProps {
  channel: RefObject<SunChannel>
  readout: ReadoutRefs
  /** Shared materials whose colors shift with the sun. */
  windowMaterial: THREE.MeshStandardMaterial
}

/**
 * Drives the whole day/night cycle every frame from the mutable channel:
 * directional sun + shadows, sky/fog palette, sun disc, window glow, and
 * the HUD readout (written straight into DOM refs — zero React state).
 */
function SunRig({ channel, readout, windowMaterial }: SunRigProps) {
  const scene = useThree((s) => s.scene)
  const lightRef = useRef<THREE.DirectionalLight | null>(null)
  const hemiRef = useRef<THREE.HemisphereLight | null>(null)
  const sunRef = useRef<THREE.Mesh | null>(null)
  const cache = useRef({ time: '', alt: '', az: '', status: '' })
  const dayGlass = useMemo(() => new THREE.Color('#354b61'), [])
  const nightGlass = useMemo(() => new THREE.Color('#ffb25e'), [])

  useFrame((_, delta) => {
    const ch = channel.current
    if (ch.playing) {
      // Intentional: the sun sweep advances the mutable channel (owned by
      // App, shared by design) so playback never touches React state.
      // oxlint-disable-next-line react/immutability
      ch.timeHours += delta * PLAY_SPEED
      // oxlint-disable-next-line react/immutability
      if (ch.timeHours > TIME_MAX) ch.timeHours = TIME_MIN
      const input = readout.scrubber.current
      // oxlint-disable-next-line react/immutability
      if (input) input.value = ch.timeHours.toFixed(2)
    }

    const pos = sunPosition(ch.dayOfYear, ch.timeHours)
    const dir = sunDirection(pos)
    const sky = skyState(pos.altitudeDeg)

    const light = lightRef.current
    if (light) {
      light.position.set(dir[0] * 46, Math.max(dir[1] * 46, -6), dir[2] * 46)
      light.intensity = sky.sunIntensity
      light.color.setRGB(sky.sunColor[0], sky.sunColor[1], sky.sunColor[2], THREE.SRGBColorSpace)
      light.visible = pos.altitudeDeg > -4
    }
    const hemi = hemiRef.current
    if (hemi) {
      hemi.intensity = sky.ambient
      hemi.color.setRGB(sky.sky[0], sky.sky[1], sky.sky[2], THREE.SRGBColorSpace)
      hemi.groundColor.setRGB(sky.fog[0] * 0.6, sky.fog[1] * 0.5, sky.fog[2] * 0.45)
    }
    const sun = sunRef.current
    if (sun) {
      sun.position.set(dir[0] * SUN_DIST, dir[1] * SUN_DIST, dir[2] * SUN_DIST)
      sun.visible = pos.altitudeDeg > -2
      const mat = sun.material as THREE.MeshBasicMaterial
      mat.color.setRGB(sky.sunColor[0], sky.sunColor[1], sky.sunColor[2], THREE.SRGBColorSpace)
    }
    if (scene.background instanceof THREE.Color) {
      scene.background.setRGB(sky.sky[0], sky.sky[1], sky.sky[2], THREE.SRGBColorSpace)
    }
    if (scene.fog) {
      scene.fog.color.setRGB(sky.fog[0], sky.fog[1], sky.fog[2], THREE.SRGBColorSpace)
    }
    // Windows glow warm at night, read as sky glass by day. Intentional
    // shared-material mutation — the frame loop owns per-frame visuals.
    const glow = Math.min(1, Math.max(0, (4 - pos.altitudeDeg) / 10))
    windowMaterial.color.copy(dayGlass).lerp(nightGlass, glow)
    windowMaterial.emissive.copy(nightGlass)
    // oxlint-disable-next-line react/immutability
    windowMaterial.emissiveIntensity = glow * 0.7

    // HUD readout — DOM writes only when the text actually changes.
    const c = cache.current
    const timeStr = formatClock(ch.timeHours)
    if (timeStr !== c.time && readout.time.current) {
      c.time = timeStr
      readout.time.current.textContent = timeStr
    }
    const altStr = `${pos.altitudeDeg.toFixed(1)}°`
    if (altStr !== c.alt && readout.alt.current) {
      c.alt = altStr
      readout.alt.current.textContent = altStr
    }
    const azStr = `${pos.azimuthDeg.toFixed(0)}°`
    if (azStr !== c.az && readout.az.current) {
      c.az = azStr
      readout.az.current.textContent = azStr
    }
    const status = patioStatus(pos.altitudeDeg, pos.azimuthDeg, ch.bearingDeg, ch.pergola)
    if (status.label !== c.status) {
      c.status = status.label
      if (readout.status.current) readout.status.current.textContent = status.label
      if (readout.detail.current) readout.detail.current.textContent = status.detail
      if (readout.dot.current)
        readout.dot.current.style.backgroundColor = STATUS_COLORS[status.id]
    }
  })

  return (
    <>
      <hemisphereLight ref={hemiRef} intensity={0.6} />
      <directionalLight
        ref={lightRef}
        position={[30, 30, 10]}
        intensity={3}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-20}
        shadow-camera-right={20}
        shadow-camera-top={20}
        shadow-camera-bottom={-20}
        shadow-camera-near={4}
        shadow-camera-far={110}
        shadow-bias={-0.0004}
      />
      <mesh ref={sunRef} scale={3.2} dispose={null}>
        <sphereGeometry args={[1, 20, 14]} />
        <meshBasicMaterial toneMapped={false} />
      </mesh>
    </>
  )
}

// ---------------------------------------------------------------------------
// The desert world + lot
// ---------------------------------------------------------------------------

function World({
  channel,
  readout,
  seasonDay,
  lotRotationY,
  pergola,
}: Pick<SceneProps, 'channel' | 'readout' | 'seasonDay' | 'lotRotationY' | 'pergola'>) {
  // Shared GPU assets, created once and disposed explicitly on unmount.
  const assets = useMemo(() => {
    const box = new THREE.BoxGeometry(1, 1, 1)
    const rockCyl = new THREE.CylinderGeometry(0.5, 0.58, 1, 9)
    const smoothCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 14)
    const cone = new THREE.ConeGeometry(0.5, 1, 6)
    const dodeca = new THREE.DodecahedronGeometry(0.55, 0)
    const plane = new THREE.PlaneGeometry(1, 1)
    const ground = new THREE.CircleGeometry(170, 56)
    const dirtTexture = createDirtTexture()
    const compassTexture = createCompassTexture()
    const materials = {
      ground: new THREE.MeshStandardMaterial({ map: dirtTexture, roughness: 0.95 }),
      rock: new THREE.MeshStandardMaterial({ roughness: 0.92 }),
      boulder: new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true }),
      foliage: new THREE.MeshStandardMaterial({ roughness: 0.8 }),
      cactus: new THREE.MeshStandardMaterial({ roughness: 0.75 }),
      lotBox: new THREE.MeshStandardMaterial({ roughness: 0.88 }),
      wood: new THREE.MeshStandardMaterial({ color: '#6b4a32', roughness: 0.7 }),
      window: new THREE.MeshStandardMaterial({
        color: '#354b61',
        roughness: 0.2,
        metalness: 0.4,
      }),
      cylProps: new THREE.MeshStandardMaterial({ roughness: 0.7 }),
      compass: new THREE.MeshBasicMaterial({
        map: compassTexture,
        transparent: true,
        depthWrite: false,
      }),
    }
    return { box, rockCyl, smoothCyl, cone, dodeca, plane, ground, dirtTexture, compassTexture, materials }
  }, [])

  useEffect(() => {
    return () => {
      // Explicit GPU disposal of every imperatively created asset.
      assets.box.dispose()
      assets.rockCyl.dispose()
      assets.smoothCyl.dispose()
      assets.cone.dispose()
      assets.dodeca.dispose()
      assets.plane.dispose()
      assets.ground.dispose()
      for (const material of Object.values(assets.materials)) material.dispose()
      // Textures disposed separately from their materials.
      assets.dirtTexture.dispose()
      assets.compassTexture.dispose()
    }
  }, [assets])

  const m = assets.materials

  return (
    <group>
      <SunRig channel={channel} readout={readout} windowMaterial={m.window} />
      <SunArc dayOfYear={seasonDay} />

      {/* Desert floor */}
      <mesh
        geometry={assets.ground}
        material={m.ground}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        dispose={null}
      />

      {/* Red-rock mesas & spires (distant backdrop — no shadow passes) */}
      <instancedMesh
        args={[assets.rockCyl, m.rock, STATIC.mesas.length]}
        ref={(mesh) => applyInstances(mesh, STATIC.mesas)}
        dispose={null}
      />

      {/* Boulders */}
      <instancedMesh
        args={[assets.dodeca, m.boulder, STATIC.boulders.length]}
        ref={(mesh) => applyInstances(mesh, STATIC.boulders)}
        castShadow
        receiveShadow
        dispose={null}
      />

      {/* Agave rosettes */}
      <instancedMesh
        args={[assets.cone, m.foliage, STATIC.agave.length]}
        ref={(mesh) => applyInstances(mesh, STATIC.agave)}
        castShadow
        dispose={null}
      />

      {/* Saguaros */}
      <instancedMesh
        args={[assets.smoothCyl, m.cactus, STATIC.saguaros.length]}
        ref={(mesh) => applyInstances(mesh, STATIC.saguaros)}
        castShadow
        dispose={null}
      />

      {/* Compass rose — world-fixed: north never rotates with the lot */}
      <mesh
        geometry={assets.plane}
        material={m.compass}
        position={[11.5, 0.05, 10.5]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[4.2, 4.2, 1]}
        dispose={null}
      />

      {/* The rotatable lot: home + patio + pergola + windows + props */}
      <group rotation={[0, lotRotationY, 0]}>
        <instancedMesh
          args={[assets.box, m.lotBox, STATIC.lotBoxes.length]}
          ref={(mesh) => applyInstances(mesh, STATIC.lotBoxes)}
          castShadow
          receiveShadow
          dispose={null}
        />
        <instancedMesh
          args={[assets.plane, m.window, STATIC.windows.length]}
          ref={(mesh) => applyInstances(mesh, STATIC.windows)}
          dispose={null}
        />
        <instancedMesh
          args={[assets.smoothCyl, m.cylProps, STATIC.cylinders.length]}
          ref={(mesh) => applyInstances(mesh, STATIC.cylinders)}
          castShadow
          dispose={null}
        />
        <group visible={pergola}>
          <instancedMesh
            args={[assets.box, m.wood, STATIC.pergola.length]}
            ref={(mesh) => applyInstances(mesh, STATIC.pergola)}
            castShadow
            receiveShadow
            dispose={null}
          />
        </group>
      </group>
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

  return (
    <Canvas
      shadows="soft"
      dpr={dpr}
      camera={{
        position: [...CAMERA_PRESETS.overview.pose.position],
        fov: 45,
        near: 0.1,
        far: 420,
      }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        props.onApiReady({
          loseContext: () => gl.forceContextLoss(),
          restoreContext: () => gl.forceContextRestore(),
        })
      }}
      className="touch-none"
    >
      <color attach="background" args={['#67a9ea']} />
      <fog attach="fog" args={['#dfd2b8', 90, 260]} />
      <PerformanceMonitor
        onDecline={() => setDpr([1, 1.25])}
        onIncline={() => setDpr([1, 2])}
        flipflops={3}
        onFallback={() => setDpr([1, 1])}
      />
      <ContextGuard onLost={props.onContextLost} onRestored={props.onContextRestored} />
      <StatsWriter statsRef={props.statsRef} />
      <CameraRig goal={props.cameraGoal} />
      <World
        channel={props.channel}
        readout={props.readout}
        seasonDay={props.seasonDay}
        lotRotationY={props.lotRotationY}
        pergola={props.pergola}
      />
    </Canvas>
  )
}
