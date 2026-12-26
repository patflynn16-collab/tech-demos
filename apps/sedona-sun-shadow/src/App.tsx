import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CAMERA_PRESETS,
  ORIENTATIONS,
  PRESET_IDS,
  STATUS_COLORS,
  lotRotationY,
  orientationById,
  patioStatus,
  type CameraPose,
  type Orientation,
  type PresetId,
} from '@/lib/lot'
import { SEASONS, TIME_MAX, TIME_MIN, formatClock, seasonById, sunPosition, type Season } from '@/lib/solar'
import { nextContextState, type ContextState } from '@/lib/context-loss'
import { cn } from '@/lib/cn'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import type { ReadoutRefs, SceneApi, SunChannel } from '@/components/scene/Scene'

// The entire Three.js chunk loads lazily behind Suspense.
const Scene = lazy(() => import('@/components/scene/Scene'))

const INITIAL_TIME = 10 // 10:00 AM — crisp morning shadows
const INITIAL_SEASON: Season['id'] = 'summer'
const INITIAL_ORIENTATION: Orientation['id'] = 'east'
const INITIAL_PERGOLA = true

function LoadingFallback() {
  return (
    <div className="flex h-full w-full items-center justify-center bg-clay-950">
      <div className="flex flex-col items-center gap-3 text-sand/85">
        <div className="size-8 animate-spin rounded-full border-2 border-ochre border-t-transparent" />
        <p className="text-sm">Raising the red rocks…</p>
      </div>
    </div>
  )
}

export default function App() {
  const [seasonId, setSeasonId] = useState<Season['id']>(INITIAL_SEASON)
  const [orientationId, setOrientationId] = useState<Orientation['id']>(INITIAL_ORIENTATION)
  const [pergola, setPergola] = useState(INITIAL_PERGOLA)
  const [playing, setPlaying] = useState(false)
  const [activePreset, setActivePreset] = useState<PresetId | null>('overview')
  const [cameraGoal, setCameraGoal] = useState<{ pose: CameraPose; seq: number }>({
    pose: CAMERA_PRESETS.overview.pose,
    seq: 0,
  })
  const [ctxState, setCtxState] = useState<ContextState>('ok')

  // Mutable channel the frame loop reads; React state above only mirrors it
  // for control highlighting. Time scrubbing/playing never re-renders React.
  const channel = useRef<SunChannel>({
    timeHours: INITIAL_TIME,
    playing: false,
    dayOfYear: seasonById(INITIAL_SEASON).dayOfYear,
    bearingDeg: orientationById(INITIAL_ORIENTATION).bearingDeg,
    pergola: INITIAL_PERGOLA,
  })

  const readout: ReadoutRefs = {
    time: useRef<HTMLElement | null>(null),
    alt: useRef<HTMLElement | null>(null),
    az: useRef<HTMLElement | null>(null),
    status: useRef<HTMLElement | null>(null),
    detail: useRef<HTMLElement | null>(null),
    dot: useRef<HTMLElement | null>(null),
    scrubber: useRef<HTMLInputElement | null>(null),
  }

  const statsRef = useRef<HTMLSpanElement | null>(null)
  const apiRef = useRef<SceneApi | null>(null)

  // First-paint readout values (the frame loop takes over once the canvas is up).
  const initial = useMemo(() => {
    const pos = sunPosition(seasonById(INITIAL_SEASON).dayOfYear, INITIAL_TIME)
    const status = patioStatus(
      pos.altitudeDeg,
      pos.azimuthDeg,
      orientationById(INITIAL_ORIENTATION).bearingDeg,
      INITIAL_PERGOLA,
    )
    return { pos, status }
  }, [])

  const season = seasonById(seasonId)

  const selectSeason = (id: Season['id']) => {
    setSeasonId(id)
    channel.current.dayOfYear = seasonById(id).dayOfYear
  }
  const selectOrientation = (id: Orientation['id']) => {
    setOrientationId(id)
    channel.current.bearingDeg = orientationById(id).bearingDeg
  }
  const togglePergola = () => {
    setPergola((p) => {
      channel.current.pergola = !p
      return !p
    })
  }
  const togglePlay = () => {
    setPlaying((p) => {
      channel.current.playing = !p
      return !p
    })
  }
  const onScrub = (value: string) => {
    channel.current.timeHours = Math.min(TIME_MAX, Math.max(TIME_MIN, parseFloat(value)))
  }

  const applyPreset = useCallback((id: PresetId) => {
    setActivePreset(id)
    setCameraGoal((goal) => ({ pose: CAMERA_PRESETS[id].pose, seq: goal.seq + 1 }))
  }, [])

  const onContextLost = useCallback(() => setCtxState((s) => nextContextState(s, 'lost')), [])
  const onContextRestored = useCallback(
    () => setCtxState((s) => nextContextState(s, 'restored')),
    [],
  )
  useEffect(() => {
    if (ctxState !== 'restored') return
    const t = setTimeout(() => setCtxState((s) => nextContextState(s, 'settle')), 2200)
    return () => clearTimeout(t)
  }, [ctxState])

  const onApiReady = useCallback((api: SceneApi) => {
    apiRef.current = api
  }, [])

  const testContextLoss = () => {
    const api = apiRef.current
    if (!api) return
    api.loseContext()
    setTimeout(() => api.restoreContext(), 1200)
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-clay-950">
      {/* 3D scene */}
      <div className="absolute inset-0">
        <Suspense fallback={<LoadingFallback />}>
          <Scene
            channel={channel}
            readout={readout}
            statsRef={statsRef}
            cameraGoal={cameraGoal}
            seasonDay={season.dayOfYear}
            lotRotationY={lotRotationY(orientationById(orientationId).bearingDeg)}
            pergola={pergola}
            onApiReady={onApiReady}
            onContextLost={onContextLost}
            onContextRestored={onContextRestored}
          />
        </Suspense>
      </div>

      {/* HUD — normal-flow column so controls can never overlap at any size */}
      <div className="pointer-events-none absolute inset-0 flex flex-col gap-2 p-2 sm:p-3">
        {/* Top bar */}
        <header className="flex flex-wrap items-start justify-between gap-2">
          <div className="pointer-events-auto rounded-2xl border border-clay-900/15 bg-white/85 px-3.5 py-2 backdrop-blur-md">
            <h1 className="text-sm font-semibold tracking-tight text-clay-900">
              Sedona Sun <span className="text-terra">&amp;</span> Shadow
            </h1>
            <p className="hidden text-xs text-clay-900/60 sm:block">
              Lot explorer · 34.87° N, 111.76° W · MST
            </p>
          </div>
          <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-2">
            <span
              data-testid="perf-chip"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-clay-900/15 bg-white/85 px-3 font-mono text-[11px] text-clay-900/80 backdrop-blur-md"
            >
              <span
                className={cn(
                  'size-1.5 rounded-full',
                  ctxState === 'ok' ? 'bg-emerald-500' : ctxState === 'lost' ? 'bg-red-500' : 'bg-ochre',
                )}
              />
              <span ref={statsRef}>DPR — · — draws · — fps</span>
            </span>
            <Button
              size="sm"
              data-testid="ctx-test"
              onClick={testContextLoss}
              title="Force a WebGL context loss + restore"
            >
              Test GPU loss
            </Button>
          </div>
        </header>

        {/* Live sun & shade readout */}
        <Card data-testid="readout" className="pointer-events-auto w-48 self-start p-3">
          <div className="flex items-baseline justify-between gap-2">
            <span ref={readout.time as React.RefObject<HTMLSpanElement>} className="text-lg leading-none font-semibold tabular-nums">
              {formatClock(INITIAL_TIME)}
            </span>
            <span className="text-[10px] text-clay-900/60">{season.dateLabel}</span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1 text-[11px] text-clay-900/75 tabular-nums">
            <span>
              Alt{' '}
              <strong ref={readout.alt as React.RefObject<HTMLElement>} data-testid="readout-alt">
                {initial.pos.altitudeDeg.toFixed(1)}°
              </strong>
            </span>
            <span>
              Az{' '}
              <strong ref={readout.az as React.RefObject<HTMLElement>} data-testid="readout-az">
                {initial.pos.azimuthDeg.toFixed(0)}°
              </strong>
            </span>
          </div>
          <div className="mt-2 border-t border-clay-900/10 pt-2">
            <div className="flex items-center gap-1.5">
              <span
                ref={readout.dot as React.RefObject<HTMLSpanElement>}
                aria-hidden
                className="inline-block size-2 shrink-0 rounded-full"
                style={{ backgroundColor: STATUS_COLORS[initial.status.id] }}
              />
              <span
                ref={readout.status as React.RefObject<HTMLSpanElement>}
                data-testid="patio-status"
                className="text-xs font-semibold"
              >
                {initial.status.label}
              </span>
            </div>
            <p
              ref={readout.detail as React.RefObject<HTMLParagraphElement>}
              className="mt-0.5 text-[10px] leading-snug text-clay-900/60"
            >
              {initial.status.detail}
            </p>
          </div>
        </Card>

        {/* Spacer — clicks fall through to OrbitControls */}
        <div className="min-h-0 flex-1" />

        {/* Bottom dock */}
        <footer className="pointer-events-auto mx-auto w-full max-w-3xl">
          <Card className="flex flex-col gap-2 p-2.5 sm:p-3">
            {/* Time scrubber */}
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant={playing ? 'terra' : 'solid'}
                data-testid="play-toggle"
                onClick={togglePlay}
                aria-label={playing ? 'Pause sun sweep' : 'Play sun sweep'}
                className="w-9 px-0"
              >
                {playing ? '❚❚' : '▶'}
              </Button>
              <input
                ref={readout.scrubber}
                type="range"
                data-testid="time-scrubber"
                className="scrubber flex-1"
                min={TIME_MIN}
                max={TIME_MAX}
                step={0.02}
                defaultValue={INITIAL_TIME}
                onInput={(e) => onScrub(e.currentTarget.value)}
                aria-label="Time of day (5:30 AM – 8:30 PM MST)"
              />
              <span className="w-9 text-right font-mono text-[10px] text-clay-900/60">MST</span>
            </div>

            {/* Season · orientation · pergola */}
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {SEASONS.map((s) => (
                <Button
                  key={s.id}
                  size="xs"
                  data-testid={`season-${s.id}`}
                  variant={seasonId === s.id ? 'terra' : 'soft'}
                  onClick={() => selectSeason(s.id)}
                  title={`${s.label} (${s.dateLabel})`}
                >
                  {s.short}
                </Button>
              ))}
              <span className="mx-0.5 h-4 w-px bg-clay-900/15" aria-hidden />
              <span className="text-[10px] font-medium text-clay-900/60">Patio</span>
              {ORIENTATIONS.map((o) => (
                <Button
                  key={o.id}
                  size="xs"
                  data-testid={`orient-${o.id}`}
                  variant={orientationId === o.id ? 'terra' : 'soft'}
                  onClick={() => selectOrientation(o.id)}
                  title={`Patio faces ${o.id} (${o.bearingDeg}°)`}
                  className="w-7 px-0"
                >
                  {o.id[0].toUpperCase()}
                </Button>
              ))}
              <span className="mx-0.5 h-4 w-px bg-clay-900/15" aria-hidden />
              <Button
                size="xs"
                data-testid="pergola-toggle"
                variant={pergola ? 'terra' : 'soft'}
                onClick={togglePergola}
                aria-pressed={pergola}
              >
                Pergola {pergola ? 'On' : 'Off'}
              </Button>
            </div>

            {/* Camera presets */}
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {PRESET_IDS.map((id) => (
                <Button
                  key={id}
                  size="xs"
                  data-testid={`preset-${id}`}
                  variant={activePreset === id ? 'solid' : 'soft'}
                  onClick={() => applyPreset(id)}
                >
                  {CAMERA_PRESETS[id].label}
                </Button>
              ))}
            </div>
          </Card>
        </footer>
      </div>

      {/* WebGL context-loss fallback overlay */}
      {ctxState === 'lost' && (
        <div
          data-testid="ctx-overlay"
          className="absolute inset-0 z-20 flex items-center justify-center bg-clay-950/85 backdrop-blur-sm"
        >
          <Card className="mx-4 max-w-sm p-5 text-center">
            <div className="mx-auto mb-3 size-8 animate-spin rounded-full border-2 border-terra border-t-transparent" />
            <h2 className="text-sm font-semibold">Graphics context lost</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-clay-900/70">
              The GPU took a siesta (this happens when phones background a tab). Hold on — the
              desert restores itself automatically.
            </p>
          </Card>
        </div>
      )}
      {ctxState === 'restored' && (
        <div
          data-testid="ctx-restored-toast"
          className="absolute top-16 left-1/2 z-20 -translate-x-1/2 rounded-full bg-terra px-4 py-1.5 text-xs font-semibold text-sand shadow-lg"
        >
          Context restored — back under the Sedona sun
        </div>
      )}
    </div>
  )
}
