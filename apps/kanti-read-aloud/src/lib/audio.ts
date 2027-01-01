/**
 * Web Audio playback behind a small interface so tests can inject a fake.
 * The AudioContext is created and resumed inside the user's Play gesture
 * (required by iOS Safari).
 */
export interface PlaybackHandle {
  /** Resolves when the chunk finishes or is stopped. */
  done: Promise<void>
  /** 0..1 fraction of this chunk that has been played (at audio time). */
  progress(): number
  /** Change playback rate mid-chunk. */
  setRate(rate: number): void
  stop(): void
}

export interface AudioSink {
  /** Create/resume the AudioContext. Call from a user gesture; throws if unavailable. */
  unlock(): Promise<void>
  play(pcm: Int16Array, sampleRate: number, rate: number): PlaybackHandle
}

export function createWebAudioSink(): AudioSink {
  let context: AudioContext | null = null

  return {
    async unlock() {
      const Ctor =
        globalThis.AudioContext ??
        (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) {
        throw new Error("Web Audio is unavailable in this browser.")
      }
      if (!context || context.state === "closed") context = new Ctor()
      // Resume inside the gesture; guard against an indefinitely pending resume.
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        await Promise.race([
          context.resume(),
          new Promise((_, reject) => {
            timer = setTimeout(
              () => reject(new Error("Audio output is blocked. Tap Play to retry.")),
              3000,
            )
          }),
        ])
      } finally {
        clearTimeout(timer)
      }
    },

    play(pcm, sampleRate, rate) {
      if (!context) throw new Error("Audio not unlocked. Press Play again.")
      const ctx = context
      const buffer = ctx.createBuffer(1, pcm.length, sampleRate)
      const channel = buffer.getChannelData(0)
      for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 32768

      const node = ctx.createBufferSource()
      node.buffer = buffer
      node.playbackRate.value = rate
      node.connect(ctx.destination)

      const chunkSeconds = pcm.length / sampleRate
      // Track audio-seconds played across mid-chunk rate changes.
      let playedAudioSeconds = 0
      let currentRate = rate
      let lastWallTime = ctx.currentTime
      let settled = false

      const advance = () => {
        const now = ctx.currentTime
        playedAudioSeconds += (now - lastWallTime) * currentRate
        lastWallTime = now
      }

      let resolveDone!: () => void
      const done = new Promise<void>((resolve) => {
        resolveDone = () => {
          if (settled) return
          settled = true
          node.disconnect()
          resolve()
        }
      })
      node.onended = () => resolveDone()
      node.start()

      return {
        done,
        progress() {
          if (settled) return 1
          advance()
          return chunkSeconds > 0 ? Math.min(1, playedAudioSeconds / chunkSeconds) : 1
        },
        setRate(next: number) {
          advance()
          currentRate = next
          node.playbackRate.value = next
        },
        stop() {
          try {
            node.stop()
          } catch {
            // Already stopped.
          }
          resolveDone()
        },
      }
    },
  }
}
