import * as kanti from "kanti-tts"

/**
 * Thin adapter over the TTS engine so the app (and its smoke tests) can
 * swap in a fake. The real engine is kanti-tts 1.0.0: a C engine compiled
 * to WebAssembly, embedded in the JS bundle as a compressed string and run
 * inside a blob module worker.
 */
export interface TtsEngine {
  /** PCM sample rate, Hz. */
  sampleRate: number
  /** Size in bytes of the embedded engine + voice payload (wasm + voice). */
  payloadBytes: number
  /** Synthesize one sentence to 16-bit mono PCM. */
  synthesize(text: string): Promise<Int16Array>
}

export function createKantiEngine(): TtsEngine {
  // `workerSource` is the embedded engine + voice the browser executes.
  // It is exported by index.js but not declared in the package types.
  const payload = (kanti as unknown as { workerSource?: unknown }).workerSource
  return {
    sampleRate: kanti.sampleRate,
    payloadBytes: typeof payload === "string" ? payload.length : 0,
    synthesize: (text) => kanti.say(text),
  }
}

/** Short text used to boot the engine and measure load time. */
export const WARM_UP_TEXT = "Fleet systems online."
