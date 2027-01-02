import { useCallback, useEffect, useRef, useState } from "react"
import type { AudioSink, PlaybackHandle } from "@/lib/audio"
import type { TtsEngine } from "@/lib/engine"
import { WARM_UP_TEXT } from "@/lib/engine"
import { splitSentences, sentenceWeights } from "@/lib/sentences"
import { clampSpeed } from "@/lib/speed"
import { EMPTY_STATS, samplesToSeconds, type SynthStats } from "@/lib/stats"
import { concatPcm } from "@/lib/wav"

export type EngineStatus = "loading" | "ready" | "error"

export interface LastRun {
  pcm: Int16Array
  sampleRate: number
}

export interface ReadAloudApi {
  engineStatus: EngineStatus
  engineError: string | null
  playing: boolean
  /** Index of the sentence being spoken, or null. */
  currentIndex: number | null
  /** Overall playback progress 0..1 (char-weighted across sentences). */
  progress: number
  stats: SynthStats
  lastRun: LastRun | null
  playbackError: string | null
  speed: number
  setSpeed: (value: number) => void
  play: (text: string) => void
  stop: () => void
}

/**
 * Orchestrates the read-aloud pipeline: warm up the engine once, then on
 * Play split the text into sentences, queue per-sentence synthesis (the
 * engine worker serializes jobs, so playback of sentence 1 starts while
 * later sentences are still rendering) and play chunks back to back.
 */
export function useReadAloud(engine: TtsEngine, sink: AudioSink): ReadAloudApi {
  const [engineStatus, setEngineStatus] = useState<EngineStatus>("loading")
  const [engineError, setEngineError] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [currentIndex, setCurrentIndex] = useState<number | null>(null)
  const [progress, setProgress] = useState(0)
  const [stats, setStats] = useState<SynthStats>(EMPTY_STATS)
  const [lastRun, setLastRun] = useState<LastRun | null>(null)
  const [playbackError, setPlaybackError] = useState<string | null>(null)
  const [speed, setSpeedState] = useState(1)

  const runIdRef = useRef(0)
  const speedRef = useRef(1)
  const handleRef = useRef<PlaybackHandle | null>(null)
  const rafRef = useRef<number | null>(null)

  // Warm up the engine once on mount: boots the blob worker, decompresses
  // the wasm and runs one short synthesis. Duration = engine load time.
  useEffect(() => {
    let cancelled = false
    const t0 = performance.now()
    engine
      .synthesize(WARM_UP_TEXT)
      .then(() => {
        if (cancelled) return
        setStats((s) => ({
          ...s,
          engineLoadMs: performance.now() - t0,
          engineBytes: engine.payloadBytes,
        }))
        setEngineStatus("ready")
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setEngineError(err instanceof Error ? err.message : String(err))
        setEngineStatus("error")
      })
    return () => {
      cancelled = true
    }
  }, [engine])

  const stopProgressLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }, [])

  const stop = useCallback(() => {
    runIdRef.current++
    handleRef.current?.stop()
    handleRef.current = null
    stopProgressLoop()
    setPlaying(false)
    setCurrentIndex(null)
    setProgress(0)
  }, [stopProgressLoop])

  const setSpeed = useCallback((value: number) => {
    const clamped = clampSpeed(value)
    speedRef.current = clamped
    setSpeedState(clamped)
    handleRef.current?.setRate(clamped)
  }, [])

  const play = useCallback(
    (text: string) => {
      const runId = ++runIdRef.current
      setPlaybackError(null)

      void (async () => {
        // Unlock audio inside the user gesture (iOS Safari).
        try {
          await sink.unlock()
        } catch (err: unknown) {
          setPlaybackError(err instanceof Error ? err.message : String(err))
          return
        }
        if (runIdRef.current !== runId) return

        const chunks = splitSentences(text)
        if (chunks.length === 0) {
          setPlaybackError("Enter some text to read aloud.")
          return
        }
        const weights = sentenceWeights(chunks)

        setPlaying(true)
        setCurrentIndex(null)
        setProgress(0)

        const pressedAt = performance.now()
        const pcms: (Int16Array | null)[] = chunks.map(() => null)

        // Queue every sentence now; the engine worker renders them in order.
        const jobs = chunks.map((chunk, i) => {
          const job = engine.synthesize(chunk.text).then((pcm) => {
            pcms[i] = pcm
            return pcm
          })
          job.catch(() => {}) // handled by the playback loop below
          return job
        })

        // Total synthesis time: worker runs back to back from kickoff
        // until the last sentence is rendered.
        void Promise.all(jobs)
          .then((all) => {
            if (runIdRef.current !== runId && all.some((p) => p == null)) return
            const synthesisMs = performance.now() - pressedAt
            const totalSamples = all.reduce((sum, p) => sum + p.length, 0)
            const audioSeconds = samplesToSeconds(totalSamples, engine.sampleRate)
            setStats((s) => ({ ...s, synthesisMs, audioSeconds }))
            setLastRun({ pcm: concatPcm(all), sampleRate: engine.sampleRate })
          })
          .catch(() => {})

        let completedWeight = 0
        try {
          for (let i = 0; i < chunks.length; i++) {
            const pcm = await jobs[i]
            if (runIdRef.current !== runId) return

            if (i === 0) {
              setStats((s) => ({ ...s, timeToFirstAudioMs: performance.now() - pressedAt }))
            }
            setCurrentIndex(i)

            const handle = sink.play(pcm, engine.sampleRate, speedRef.current)
            handleRef.current = handle

            const weight = weights[i]
            const base = completedWeight
            stopProgressLoop()
            const tick = () => {
              setProgress(Math.min(1, base + weight * handle.progress()))
              rafRef.current = requestAnimationFrame(tick)
            }
            rafRef.current = requestAnimationFrame(tick)

            await handle.done
            stopProgressLoop()
            if (runIdRef.current !== runId) return
            completedWeight += weight
            setProgress(Math.min(1, completedWeight))
          }
          setPlaying(false)
          setCurrentIndex(null)
          setProgress(1)
          handleRef.current = null
        } catch (err: unknown) {
          if (runIdRef.current !== runId) return
          stopProgressLoop()
          setPlaying(false)
          setCurrentIndex(null)
          setProgress(0)
          handleRef.current = null
          setPlaybackError(err instanceof Error ? err.message : String(err))
        }
      })()
    },
    [engine, sink, stopProgressLoop],
  )

  useEffect(() => stop, [stop])

  return {
    engineStatus,
    engineError,
    playing,
    currentIndex,
    progress,
    stats,
    lastRun,
    playbackError,
    speed,
    setSpeed,
    play,
    stop,
  }
}
