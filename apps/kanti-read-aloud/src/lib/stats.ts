/** Stats shown under the text box. Times in ms, sizes in bytes. */
export interface SynthStats {
  /** Time the warm-up synthesis took (WASM engine boot + first run). */
  engineLoadMs: number | null
  /** Press Play → first audible sample, for the last run. */
  timeToFirstAudioMs: number | null
  /** Total synthesized audio duration at 1x, seconds. */
  audioSeconds: number | null
  /** Total time spent synthesizing, ms. */
  synthesisMs: number | null
  /** Embedded engine + voice payload size in bytes. */
  engineBytes: number | null
}

export const EMPTY_STATS: SynthStats = {
  engineLoadMs: null,
  timeToFirstAudioMs: null,
  audioSeconds: null,
  synthesisMs: null,
  engineBytes: null,
}

export function samplesToSeconds(sampleCount: number, sampleRate: number): number {
  if (sampleRate <= 0) return 0
  return sampleCount / sampleRate
}

/**
 * Real-time factor: seconds of compute per second of audio.
 * 0.5 means synthesis runs twice as fast as playback. Lower is better.
 */
export function realTimeFactor(synthesisMs: number, audioSeconds: number): number | null {
  if (!Number.isFinite(synthesisMs) || !Number.isFinite(audioSeconds)) return null
  if (synthesisMs < 0 || audioSeconds <= 0) return null
  return synthesisMs / 1000 / audioSeconds
}

export function formatMs(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`
  return `${(ms / 1000).toFixed(2)} s`
}

export function formatSeconds(seconds: number): string {
  if (seconds < 10) return `${seconds.toFixed(1)} s`
  const mins = Math.floor(seconds / 60)
  const secs = Math.round(seconds % 60)
  return mins > 0 ? `${mins}m ${String(secs).padStart(2, "0")}s` : `${Math.round(seconds)} s`
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function formatRtf(rtf: number): string {
  return `${rtf.toFixed(2)}× RT`
}
