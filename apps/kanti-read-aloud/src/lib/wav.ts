/**
 * Encode 16-bit mono PCM as a WAV (RIFF) file.
 *
 * Layout: 44-byte canonical header (PCM format 1, mono, 16-bit)
 * followed by little-endian samples.
 */
export function encodeWav(samples: Int16Array, sampleRate: number): Uint8Array {
  const dataBytes = samples.length * 2
  const bytes = new Uint8Array(44 + dataBytes)
  const view = new DataView(bytes.buffer)
  const ascii = new TextEncoder()

  bytes.set(ascii.encode("RIFF"), 0)
  view.setUint32(4, 36 + dataBytes, true) // file size - 8
  bytes.set(ascii.encode("WAVE"), 8)

  bytes.set(ascii.encode("fmt "), 12)
  view.setUint32(16, 16, true) // fmt chunk size
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true) // byte rate = rate * channels * 2
  view.setUint16(32, 2, true) // block align
  view.setUint16(34, 16, true) // bits per sample

  bytes.set(ascii.encode("data"), 36)
  view.setUint32(40, dataBytes, true)

  for (let i = 0; i < samples.length; i++) {
    view.setInt16(44 + i * 2, samples[i], true)
  }
  return bytes
}

/** Concatenate PCM chunks into one buffer (for the WAV download). */
export function concatPcm(chunks: Int16Array[]): Int16Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0)
  const out = new Int16Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}
