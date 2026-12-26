/**
 * The whole 3D chunk, lazy-loaded behind <Suspense> from App.
 *
 * Engineering notes:
 * - Everything repeated is drawn with InstancedMesh (tiles, desks, legs,
 *   chairs, monitors, beacons…) from a handful of shared unit geometries,
 *   keeping the scene around ~20 draw calls (< 50 target incl. shadows).
 * - useFrame loops mutate Three.js objects through refs only — no React
 *   state is ever set from the frame loop.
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
    // Glass privacy panel behind the desk
    glass.push({ p: at(-0.62, 0, 1.12), ry, s: [2.2, 0.72, 0.03] })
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
