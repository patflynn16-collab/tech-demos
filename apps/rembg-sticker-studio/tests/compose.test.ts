import { describe, expect, test } from 'bun:test'
import {
  type Raster,
  alphaOf,
  compositeOver,
  distanceToForeground,
  fillLinearGradient,
  fillSolid,
  fitWithin,
  hexToRgb,
  makeRaster,
  outlineAlpha,
  tintAlpha,
} from '../src/lib/compose'
import { composeRaster, DEFAULT_OPTIONS } from '../src/lib/render'

function pixel(raster: Raster, x: number, y: number): number[] {
  const o = (y * raster.width + x) * 4
  return Array.from(raster.data.slice(o, o + 4))
}

describe('fitWithin (downscale sizing)', () => {
  test('leaves small images untouched', () => {
    expect(fitWithin(800, 600, 2048)).toEqual({ width: 800, height: 600 })
  })
  test('downscales the long edge to the max, keeping aspect', () => {
    expect(fitWithin(4096, 2048, 2048)).toEqual({ width: 2048, height: 1024 })
    expect(fitWithin(1000, 4000, 2048)).toEqual({ width: 512, height: 2048 })
  })
  test('never collapses a dimension to zero', () => {
    expect(fitWithin(10000, 2, 2048).height).toBeGreaterThanOrEqual(1)
  })
})

describe('hexToRgb', () => {
  test('parses 6- and 3-digit hex', () => {
    expect(hexToRgb('#ff8000')).toEqual({ r: 255, g: 128, b: 0 })
    expect(hexToRgb('#fff')).toEqual({ r: 255, g: 255, b: 255 })
  })
})

describe('distanceToForeground + outlineAlpha (mask dilation)', () => {
  // 7x7 grid with a single opaque pixel in the center.
  const size = 7
  const alpha = new Uint8ClampedArray(size * size)
  alpha[3 * size + 3] = 255
  const dist = distanceToForeground(alpha, size, size)

  test('is zero on the subject', () => {
    expect(dist[3 * size + 3]).toBe(0)
  })
  test('is exact Euclidean distance elsewhere', () => {
    expect(dist[3 * size + 4]).toBeCloseTo(1, 5)
    expect(dist[2 * size + 2]).toBeCloseTo(Math.SQRT2, 5)
    expect(dist[0]).toBeCloseTo(Math.hypot(3, 3), 5)
  })
  test('dilating by radius 2 covers a disc of radius 2', () => {
    const out = outlineAlpha(dist, 2)
    expect(out[3 * size + 3]).toBe(255) // center
    expect(out[3 * size + 5]).toBe(255) // distance 2
    expect(out[3 * size + 6]).toBe(0) // distance 3
    expect(out[1 * size + 1]).toBeGreaterThan(0) // distance 2.83 -> anti-aliased? no: > r+1 => 0
  })
  test('edge is anti-aliased between r and r+1', () => {
    const out = outlineAlpha(dist, 1)
    const d = Math.SQRT2 // 1.414… between 1 and 2
    const expected = Math.round((1 + 1 - d) * 255)
    expect(out[2 * size + 4]).toBe(expected)
  })
})

describe('fills', () => {
  test('solid fill sets every pixel', () => {
    const r = fillSolid(3, 2, { r: 10, g: 20, b: 30 })
    expect(pixel(r, 0, 0)).toEqual([10, 20, 30, 255])
    expect(pixel(r, 2, 1)).toEqual([10, 20, 30, 255])
  })
  test('gradient at 90° goes left→right', () => {
    const r = fillLinearGradient(11, 3, 90, { r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 })
    expect(pixel(r, 0, 1)[0]).toBe(0)
    expect(pixel(r, 10, 1)[0]).toBe(255)
    expect(pixel(r, 5, 1)[0]).toBeGreaterThan(100)
    expect(pixel(r, 5, 1)[0]).toBeLessThan(155)
  })
  test('gradient at 0° goes bottom→top', () => {
    const r = fillLinearGradient(3, 11, 0, { r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 })
    expect(pixel(r, 1, 10)[0]).toBe(0) // bottom = first stop
    expect(pixel(r, 1, 0)[0]).toBe(255) // top = last stop
  })
})

describe('compositeOver', () => {
  test('opaque source replaces destination', () => {
    const dst = fillSolid(2, 2, { r: 1, g: 2, b: 3 })
    const src = fillSolid(2, 2, { r: 200, g: 100, b: 50 })
    compositeOver(dst, src)
    expect(pixel(dst, 1, 1)).toEqual([200, 100, 50, 255])
  })
  test('50% source blends halfway over opaque destination', () => {
    const dst = fillSolid(1, 1, { r: 0, g: 0, b: 0 })
    const src = makeRaster(1, 1)
    src.data.set([255, 255, 255, 128])
    compositeOver(dst, src)
    const [r, , , a] = pixel(dst, 0, 0)
    expect(a).toBe(255)
    expect(r).toBeGreaterThan(125)
    expect(r).toBeLessThan(131)
  })
  test('transparent source leaves destination alone', () => {
    const dst = fillSolid(1, 1, { r: 9, g: 8, b: 7 })
    compositeOver(dst, makeRaster(1, 1))
    expect(pixel(dst, 0, 0)).toEqual([9, 8, 7, 255])
  })
})

describe('composeRaster (background + outline + cutout)', () => {
  // A 9x9 cutout with a single red subject pixel in the middle.
  const size = 9
  const cutout = makeRaster(size, size)
  const center = (4 * size + 4) * 4
  cutout.data[center] = 255
  cutout.data[center + 3] = 255
  const distance = distanceToForeground(alphaOf(cutout), size, size)

  test('solid background shows behind, outline rings the subject, subject on top', () => {
    const out = composeRaster(cutout, distance, {
      ...DEFAULT_OPTIONS,
      background: { ...DEFAULT_OPTIONS.background, type: 'solid', color: '#0000ff' },
      outline: { width: 2, color: '#ffffff' },
      shadow: { ...DEFAULT_OPTIONS.shadow, enabled: false },
    })
    expect(pixel(out, 4, 4)).toEqual([255, 0, 0, 255]) // subject
    expect(pixel(out, 4, 6)).toEqual([255, 255, 255, 255]) // outline at distance 2
    expect(pixel(out, 0, 0)).toEqual([0, 0, 255, 255]) // background corner
  })

  test('transparent background keeps alpha 0 outside the sticker', () => {
    const out = composeRaster(cutout, distance, {
      ...DEFAULT_OPTIONS,
      background: { ...DEFAULT_OPTIONS.background, type: 'transparent' },
      outline: { width: 1, color: '#ffffff' },
    })
    expect(pixel(out, 0, 0)[3]).toBe(0)
    expect(pixel(out, 4, 4)[3]).toBe(255)
  })

  test('tintAlpha colors exactly the silhouette', () => {
    const silhouette = outlineAlpha(distance, 1)
    const tinted = tintAlpha(silhouette, size, size, { r: 1, g: 2, b: 3 })
    expect(pixel(tinted, 4, 5)).toEqual([1, 2, 3, 255])
    expect(pixel(tinted, 0, 0)[3]).toBe(0)
  })
})
