/**
 * Pure pixel math for the sticker compositor. Everything in this file works
 * on plain typed arrays so it can run (and be tested) without a DOM canvas.
 *
 * Rasters are RGBA, 8 bits per channel, row-major.
 */

export interface Raster {
  width: number
  height: number
  data: Uint8ClampedArray<ArrayBuffer>
}

export interface Rgb {
  r: number
  g: number
  b: number
}

export function makeRaster(width: number, height: number): Raster {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) }
}

/** Fit (width, height) inside a max long edge, preserving aspect ratio. */
export function fitWithin(width: number, height: number, maxLongEdge: number): { width: number; height: number } {
  const long = Math.max(width, height)
  if (long <= maxLongEdge) return { width, height }
  const scale = maxLongEdge / long
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

export function hexToRgb(hex: string): Rgb {
  let h = hex.replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  const n = Number.parseInt(h, 16)
  return { r: (n >> 16) & 0xff, g: (n >> 8) & 0xff, b: n & 0xff }
}

/** Extract the alpha channel of an RGBA raster. */
export function alphaOf(raster: Raster): Uint8ClampedArray {
  const { data, width, height } = raster
  const alpha = new Uint8ClampedArray(width * height)
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3]
  return alpha
}

const INF = 1e20

/** Felzenszwalb & Huttenlocher 1D squared distance transform. */
function dt1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0
  v[0] = 0
  z[0] = -INF
  z[1] = INF
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    while (s <= z[k]) {
      k--
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    }
    k++
    v[k] = q
    z[k] = s
    z[k + 1] = INF
  }
  k = 0
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++
    const dq = q - v[k]
    d[q] = dq * dq + f[v[k]]
  }
}

/**
 * Exact Euclidean distance (in pixels) from every pixel to the nearest
 * "foreground" pixel, where foreground means alpha > threshold.
 * Foreground pixels get distance 0.
 */
export function distanceToForeground(
  alpha: Uint8ClampedArray,
  width: number,
  height: number,
  threshold = 127,
): Float32Array {
  const grid = new Float64Array(width * height)
  for (let i = 0; i < grid.length; i++) grid[i] = alpha[i] > threshold ? 0 : INF

  const maxDim = Math.max(width, height)
  const f = new Float64Array(maxDim)
  const d = new Float64Array(maxDim)
  const v = new Int32Array(maxDim)
  const z = new Float64Array(maxDim + 1)

  // Columns.
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) f[y] = grid[y * width + x]
    dt1d(f, height, d, v, z)
    for (let y = 0; y < height; y++) grid[y * width + x] = d[y]
  }
  // Rows.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) f[x] = grid[y * width + x]
    dt1d(f, width, d, v, z)
    for (let x = 0; x < width; x++) grid[y * width + x] = d[x]
  }

  const dist = new Float32Array(width * height)
  for (let i = 0; i < dist.length; i++) dist[i] = Math.sqrt(grid[i])
  return dist
}

/**
 * Build a dilated silhouette alpha from a distance field: fully opaque where
 * the distance to the subject is <= radius, with a 1px anti-aliased edge.
 * radius 0 returns the plain (thresholded, soft-edged) silhouette.
 */
export function outlineAlpha(dist: Float32Array, radius: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(dist.length)
  for (let i = 0; i < dist.length; i++) {
    const d = dist[i]
    if (d <= radius) out[i] = 255
    else if (d < radius + 1) out[i] = Math.round((radius + 1 - d) * 255)
    else out[i] = 0
  }
  return out
}

/** Tint a single-channel alpha into a solid-color RGBA raster. */
export function tintAlpha(alpha: Uint8ClampedArray, width: number, height: number, color: Rgb): Raster {
  const raster = makeRaster(width, height)
  const { data } = raster
  for (let i = 0; i < alpha.length; i++) {
    const o = i * 4
    data[o] = color.r
    data[o + 1] = color.g
    data[o + 2] = color.b
    data[o + 3] = alpha[i]
  }
  return raster
}

export function fillSolid(width: number, height: number, color: Rgb): Raster {
  const raster = makeRaster(width, height)
  const { data } = raster
  for (let i = 0; i < width * height; i++) {
    const o = i * 4
    data[o] = color.r
    data[o + 1] = color.g
    data[o + 2] = color.b
    data[o + 3] = 255
  }
  return raster
}

/**
 * Linear gradient fill. Angle is in degrees, CSS-style: 0° points up
 * (first stop at the bottom), 90° points right (first stop at the left).
 */
export function fillLinearGradient(width: number, height: number, angleDeg: number, from: Rgb, to: Rgb): Raster {
  const raster = makeRaster(width, height)
  const { data } = raster
  const rad = (angleDeg * Math.PI) / 180
  // Direction the gradient progresses in, y flipped because raster y grows down.
  const dx = Math.sin(rad)
  const dy = -Math.cos(rad)
  const cx = (width - 1) / 2
  const cy = (height - 1) / 2
  // Project the corners to find the gradient extent.
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  for (const [px, py] of [[0, 0], [width - 1, 0], [0, height - 1], [width - 1, height - 1]]) {
    const t = (px - cx) * dx + (py - cy) * dy
    if (t < min) min = t
    if (t > max) max = t
  }
  const span = max - min || 1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const t = ((x - cx) * dx + (y - cy) * dy - min) / span
      const o = (y * width + x) * 4
      data[o] = Math.round(from.r + (to.r - from.r) * t)
      data[o + 1] = Math.round(from.g + (to.g - from.g) * t)
      data[o + 2] = Math.round(from.b + (to.b - from.b) * t)
      data[o + 3] = 255
    }
  }
  return raster
}

/** Composite src over dst (premultiplied "over" operator), writing into dst. */
export function compositeOver(dst: Raster, src: Raster): void {
  if (dst.width !== src.width || dst.height !== src.height) {
    throw new Error('compositeOver: raster sizes differ')
  }
  const a = dst.data
  const b = src.data
  for (let i = 0; i < a.length; i += 4) {
    const sa = b[i + 3] / 255
    if (sa === 0) continue
    const da = a[i + 3] / 255
    const outA = sa + da * (1 - sa)
    if (outA === 0) {
      a[i] = a[i + 1] = a[i + 2] = a[i + 3] = 0
      continue
    }
    for (let c = 0; c < 3; c++) {
      a[i + c] = Math.round((b[i + c] * sa + a[i + c] * da * (1 - sa)) / outA)
    }
    a[i + 3] = Math.round(outA * 255)
  }
}
