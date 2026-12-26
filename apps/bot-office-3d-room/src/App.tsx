import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import {
  BOTS,
  CAMERA_PRESETS,
  PRESET_IDS,
  STATUS_META,
  deskCameraPose,
  nextStatus,
  type BotStatus,
  type CameraPose,
  type PresetId,
} from '@/lib/bots'
import { nextContextState, type ContextState } from '@/lib/context-loss'
import { cn } from '@/lib/cn'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import type { FxChannel, SceneApi } from '@/components/scene/Scene'

// The entire Three.js chunk loads lazily behind Suspense.
const Scene = lazy(() => import('@/components/scene/Scene'))

function StatusDot({ status, className }: { status: BotStatus; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('inline-block size-2 shrink-0 rounded-full', className)}
      style={{ backgroundColor: STATUS_META[status].color }}
    />
  )
}

function LoadingFallback() {
  return (
    <div className="flex h-full w-full items-center justify-center bg-navy-950">
      <div className="flex flex-col items-center gap-3 text-ivory/80">
        <div className="size-8 animate-spin rounded-full border-2 border-gold border-t-transparent" />
        <p className="text-sm">Warming up the office…</p>
      </div>
    </div>
  )
}

export default function App() {
  const [theme, setTheme] = useState<'day' | 'night'>('day')
  const [statuses, setStatuses] = useState<BotStatus[]>(() => BOTS.map((b) => b.initialStatus))
  const [selected, setSelected] = useState<number | null>(null)
  const [cameraGoal, setCameraGoal] = useState<{ pose: CameraPose; seq: number }>({
    pose: CAMERA_PRESETS.overview.pose,
    seq: 0,
  })
  const [activePreset, setActivePreset] = useState<PresetId | null>('overview')
  const [ctxState, setCtxState] = useState<ContextState>('ok')

  const fxRef = useRef<FxChannel>({ pulseRequested: false, pulseStart: -Infinity })
  const statsRef = useRef<HTMLSpanElement | null>(null)
  const apiRef = useRef<SceneApi | null>(null)

  const flyTo = useCallback((pose: CameraPose) => {
    setCameraGoal((goal) => ({ pose, seq: goal.seq + 1 }))
  }, [])

  const selectDesk = useCallback(
    (index: number | null) => {
      setSelected(index)
      setActivePreset(null)
      if (index !== null) {
        const portrait = window.innerHeight > window.innerWidth
        flyTo(deskCameraPose(index, portrait ? 1.5 : 1))
      }
    },
    [flyTo],
  )

  const applyPreset = useCallback(
    (id: PresetId) => {
      setActivePreset(id)
      flyTo(CAMERA_PRESETS[id].pose)
    },
    [flyTo],
  )

  // Live simulated statuses: every few seconds one bot changes state.
  useEffect(() => {
    const timer = setInterval(() => {
      setStatuses((prev) => {
        const i = Math.floor(Math.random() * prev.length)
        const next = [...prev]
        next[i] = nextStatus(prev[i])
        return next
      })
    }, 6000)
    return () => clearInterval(timer)
  }, [])

  const cycleSelected = () => {
    if (selected === null) return
    setStatuses((prev) => {
      const next = [...prev]
      next[selected] = nextStatus(prev[selected])
      return next
    })
  }

  const fleetStandup = () => {
    fxRef.current.pulseRequested = true
    setStatuses(BOTS.map(() => 'active'))
  }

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

  const bot = selected !== null ? BOTS[selected] : null
  const botStatus = selected !== null ? statuses[selected] : null

  return (
    <div className={cn('h-full w-full', theme === 'night' && 'dark')}>
      <div className="relative h-full w-full overflow-hidden bg-navy-950">
        {/* 3D scene */}
        <div className="absolute inset-0">
          <Suspense fallback={<LoadingFallback />}>
            <Scene
              theme={theme}
              statuses={statuses}
              selected={selected}
              cameraGoal={cameraGoal}
              fxRef={fxRef}
              statsRef={statsRef}
              onApiReady={onApiReady}
              onSelectDesk={selectDesk}
              onContextLost={onContextLost}
              onContextRestored={onContextRestored}
            />
          </Suspense>
        </div>

        {/* Top bar */}
        <header className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-3">
          <div className="pointer-events-auto rounded-2xl border border-navy-900/15 bg-white/85 px-3.5 py-2 backdrop-blur-md dark:border-ivory/10 dark:bg-navy-900/85">
            <h1 className="text-sm font-semibold tracking-tight text-navy-900 dark:text-ivory">
              Bot Office <span className="text-gold">·</span> 3D Room
            </h1>
            <p className="hidden text-xs text-navy-900/60 sm:block dark:text-ivory/60">
              8 bots, one studio — click a desk to visit
            </p>
          </div>
          <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-2">
            <span
              data-testid="perf-chip"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-navy-900/15 bg-white/85 px-3 font-mono text-[11px] text-navy-900/80 backdrop-blur-md dark:border-ivory/10 dark:bg-navy-900/85 dark:text-ivory/80"
            >
              <span
                className={cn(
                  'size-1.5 rounded-full',
                  ctxState === 'ok' ? 'bg-emerald-500' : ctxState === 'lost' ? 'bg-red-500' : 'bg-gold',
                )}
              />
              <span ref={statsRef}>DPR — · — draws · — fps</span>
            </span>
            <Button size="sm" data-testid="ctx-test" onClick={testContextLoss} title="Force a WebGL context loss + restore">
              Test GPU loss
            </Button>
            <Button
              size="sm"
              data-testid="theme-toggle"
              onClick={() => setTheme((t) => (t === 'day' ? 'night' : 'day'))}
              aria-label="Toggle day/night lighting"
            >
              {theme === 'day' ? '◐ Night' : '◑ Day'}
            </Button>
          </div>
        </header>

        {/* Detail card */}
        {bot && botStatus && (
          <Card
            data-testid="detail-card"
            className="absolute right-3 bottom-[8.5rem] left-3 z-10 p-4 sm:top-[4.6rem] sm:bottom-auto sm:left-auto sm:w-80"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden
                  className="flex size-9 items-center justify-center rounded-xl text-sm font-bold text-navy-950"
                  style={{ backgroundColor: bot.accent }}
                >
                  {bot.name.slice(0, 1)}
                </span>
                <div>
                  <h2 className="text-sm leading-tight font-semibold">{bot.name}</h2>
                  <p className="text-xs text-navy-900/60 dark:text-ivory/60">{bot.role}</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close details"
                onClick={() => selectDesk(null)}
                className="cursor-pointer rounded-full px-2 py-0.5 text-sm text-navy-900/50 hover:bg-navy-900/10 dark:text-ivory/50 dark:hover:bg-ivory/10"
              >
                ✕
              </button>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-navy-900/75 dark:text-ivory/75">
              {bot.blurb}
            </p>
            <div className="mt-3 flex items-center gap-1.5 text-xs" data-testid="detail-status">
              <StatusDot status={botStatus} />
              <span className="font-medium">{STATUS_META[botStatus].label}</span>
              <span className="text-navy-900/50 dark:text-ivory/50">· live simulated</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="solid" data-testid="cycle-status" onClick={cycleSelected}>
                Cycle status
              </Button>
              <Button size="sm" variant="gold" data-testid="fleet-standup" onClick={fleetStandup}>
                Fleet standup
              </Button>
            </div>
          </Card>
        )}

        {/* Bottom dock: camera presets + fleet roster */}
        <footer className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 p-3">
          <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1.5">
            {PRESET_IDS.map((id) => (
              <Button
                key={id}
                size="sm"
                data-testid={`preset-${id}`}
                variant={activePreset === id ? 'gold' : 'soft'}
                onClick={() => applyPreset(id)}
              >
                {CAMERA_PRESETS[id].label}
              </Button>
            ))}
          </div>
          <div className="roster-scroll pointer-events-auto flex max-w-full gap-1.5 overflow-x-auto rounded-2xl border border-navy-900/15 bg-white/85 p-1.5 backdrop-blur-md dark:border-ivory/10 dark:bg-navy-900/85">
            {BOTS.map((b, i) => (
              <button
                key={b.id}
                type="button"
                data-testid={`bot-chip-${b.id}`}
                onClick={() => selectDesk(i)}
                className={cn(
                  'flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors',
                  selected === i
                    ? 'bg-gold text-navy-950'
                    : 'text-navy-900/80 hover:bg-navy-900/10 dark:text-ivory/80 dark:hover:bg-ivory/10',
                )}
              >
                <StatusDot status={statuses[i]} />
                <span className="whitespace-nowrap">{b.name}</span>
              </button>
            ))}
          </div>
        </footer>

        {/* WebGL context-loss fallback overlay */}
        {ctxState === 'lost' && (
          <div
            data-testid="ctx-overlay"
            className="absolute inset-0 z-20 flex items-center justify-center bg-navy-950/85 backdrop-blur-sm"
          >
            <Card className="mx-4 max-w-sm p-5 text-center">
              <div className="mx-auto mb-3 size-8 animate-spin rounded-full border-2 border-gold border-t-transparent" />
              <h2 className="text-sm font-semibold">Graphics context lost</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-navy-900/70 dark:text-ivory/70">
                The GPU took a nap (this happens when phones background a tab). Hold on — the room
                restores itself automatically.
              </p>
            </Card>
          </div>
        )}
        {ctxState === 'restored' && (
          <div
            data-testid="ctx-restored-toast"
            className="absolute top-16 left-1/2 z-20 -translate-x-1/2 rounded-full bg-gold px-4 py-1.5 text-xs font-semibold text-navy-950 shadow-lg"
          >
            Context restored — back in the office
          </div>
        )}
      </div>
    </div>
  )
}
