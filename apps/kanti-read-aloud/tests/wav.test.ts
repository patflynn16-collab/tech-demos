import { describe, expect, test } from "bun:test"
import { concatPcm, encodeWav } from "../src/lib/wav"

const ascii = (bytes: Uint8Array, start: number, length: number) =>
  new TextDecoder().decode(bytes.slice(start, start + length))

describe("encodeWav", () => {
  const samples = new Int16Array([0, 1000, -1000, 32767, -32768])
  const rate = 24000
  const wav = encodeWav(samples, rate)
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength)

  test("has a 44-byte canonical header plus the sample data", () => {
    expect(wav.length).toBe(44 + samples.length * 2)
  })

  test("writes RIFF/WAVE/fmt/data magics in the right places", () => {
    expect(ascii(wav, 0, 4)).toBe("RIFF")
    expect(ascii(wav, 8, 4)).toBe("WAVE")
    expect(ascii(wav, 12, 4)).toBe("fmt ")
    expect(ascii(wav, 36, 4)).toBe("data")
  })

  test("writes correct chunk sizes", () => {
    expect(view.getUint32(4, true)).toBe(wav.length - 8) // RIFF size
    expect(view.getUint32(16, true)).toBe(16) // fmt chunk size
    expect(view.getUint32(40, true)).toBe(samples.length * 2) // data size
  })

  test("describes 16-bit mono PCM at the given rate", () => {
    expect(view.getUint16(20, true)).toBe(1) // PCM
    expect(view.getUint16(22, true)).toBe(1) // mono
    expect(view.getUint32(24, true)).toBe(rate)
    expect(view.getUint32(28, true)).toBe(rate * 2) // byte rate
    expect(view.getUint16(32, true)).toBe(2) // block align
    expect(view.getUint16(34, true)).toBe(16) // bits per sample
  })

  test("stores samples little-endian, including extremes", () => {
    expect(view.getInt16(44, true)).toBe(0)
    expect(view.getInt16(46, true)).toBe(1000)
    expect(view.getInt16(48, true)).toBe(-1000)
    expect(view.getInt16(50, true)).toBe(32767)
    expect(view.getInt16(52, true)).toBe(-32768)
  })

  test("handles empty input with a valid header", () => {
    const empty = encodeWav(new Int16Array(0), rate)
    expect(empty.length).toBe(44)
    const v = new DataView(empty.buffer)
    expect(v.getUint32(40, true)).toBe(0)
  })
})

describe("concatPcm", () => {
  test("concatenates chunks in order", () => {
    const joined = concatPcm([new Int16Array([1, 2]), new Int16Array([3]), new Int16Array([4, 5])])
    expect(Array.from(joined)).toEqual([1, 2, 3, 4, 5])
  })

  test("returns an empty buffer for no chunks", () => {
    expect(concatPcm([]).length).toBe(0)
  })
})
