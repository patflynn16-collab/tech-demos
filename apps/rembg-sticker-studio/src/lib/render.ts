/**
 * Browser-side canvas glue around the pure functions in compose.ts:
 * decoding, downscaling, and assembling the final sticker canvas.
 */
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
} from './compose'

export const MAX_LONG_EDGE = 2048

export interface BackgroundOptions {
  type: 'transparent' | 'solid' | 'gradient'
  color: string
  gradientFrom: string
  gradientTo: string
  gradientAngle: number
}

export interface OutlineOptions {
  width: number
  color: string
}

export interface ShadowOptions {
  enabled: boolean
  blur: number
  offsetY: number
  opacity: number
}

export interface StickerOptions {
  background: BackgroundOptions
  outline: OutlineOptions
  shadow: ShadowOptions
}

export const DEFAULT_OPTIONS: StickerOptions = {
  background: {
    type: 'transparent',
    color: '#0ea5e9',
    gradientFrom: '#f0abfc',
    gradientTo: '#38bdf8',
    gradientAngle: 135,
  },
  outline: { width: 12, color: '#ffffff' },
  shadow: { enabled: true, blur: 18, offsetY: 10, opacity: 0.45 },
}

/** Decode an image blob and downscale it so the long edge is <= MAX_LONG_EDGE. */
export async function decodeAndDownscale(blob: Blob): Promise<{ canvas: HTMLCanvasElement; blob: Blob }> {
  const bitmap = await createImageBitmap(blob)
  const { width, height } = fitWithin(bitmap.width, bitmap.height, MAX_LONG_EDGE)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D is not available')
  ctx.drawImage(bitmap, 0, 0, width, height)
  const unchanged = width === bitmap.width && height === bitmap.height
  bitmap.close()
  const resized = unchanged ? blob : await canvasToBlob(canvas, 'image/png')
  return { canvas, blob: resized }
}

export async function rasterFromBlob(blob: Blob): Promise<Raster> {
  const bitmap = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D is not available')
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  return { width: img.width, height: img.height, data: img.data }
}

function canvasOfRaster(raster: Raster): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = raster.width
  canvas.height = raster.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D is not available')
  ctx.putImageData(new ImageData(raster.data, raster.width, raster.height), 0, 0)
  return canvas
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png'): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not export canvas'))), type)
  })
}

export interface StickerLayers {
  cutout: Raster
  /** Distance of every pixel to the subject, reused across renders. */
  distance: Float32Array
}

export function buildLayers(cutout: Raster): StickerLayers {
  const alpha = alphaOf(cutout)
  const distance = distanceToForeground(alpha, cutout.width, cutout.height)
  return { cutout, distance }
}

/** Render the styled sticker into a canvas at full cutout resolution. */
export function renderSticker(layers: StickerLayers, options: StickerOptions): HTMLCanvasElement {
  const { cutout, distance } = layers
  const { width, height } = cutout

  const out = document.createElement('canvas')
  out.width = width
  out.height = height
  const ctx = out.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D is not available')

  // 1. Background.
  const bg = options.background
  if (bg.type !== 'transparent') {
    const raster =
      bg.type === 'solid'
        ? fillSolid(width, height, hexToRgb(bg.color))
        : fillLinearGradient(width, height, bg.gradientAngle, hexToRgb(bg.gradientFrom), hexToRgb(bg.gradientTo))
    ctx.drawImage(canvasOfRaster(raster), 0, 0)
  }

  // Silhouette of the sticker body (subject dilated by the outline width).
  const silhouette = outlineAlpha(distance, Math.max(0, options.outline.width))

  // 2. Drop shadow: the silhouette, blurred and offset.
  if (options.shadow.enabled && options.shadow.opacity > 0) {
    const shadowRaster = tintAlpha(silhouette, width, height, { r: 15, g: 23, b: 42 })
    ctx.save()
    ctx.globalAlpha = options.shadow.opacity
    ctx.filter = `blur(${options.shadow.blur}px)`
    ctx.drawImage(canvasOfRaster(shadowRaster), 0, options.shadow.offsetY)
    ctx.restore()
  }

  // 3. Outline (the dilated silhouette in the outline color) under the cutout.
  if (options.outline.width > 0) {
    const outlineRaster = tintAlpha(silhouette, width, height, hexToRgb(options.outline.color))
    ctx.drawImage(canvasOfRaster(outlineRaster), 0, 0)
  }

  // 4. The cut-out subject on top.
  ctx.drawImage(canvasOfRaster(cutout), 0, 0)

  return out
}

/** Pure-raster version of the composite used by tests (no shadow blur). */
export function composeRaster(cutout: Raster, distance: Float32Array, options: StickerOptions): Raster {
  const { width, height } = cutout
  const out = makeRaster(width, height)
  const bg = options.background
  if (bg.type === 'solid') compositeOver(out, fillSolid(width, height, hexToRgb(bg.color)))
  if (bg.type === 'gradient') {
    compositeOver(
      out,
      fillLinearGradient(width, height, bg.gradientAngle, hexToRgb(bg.gradientFrom), hexToRgb(bg.gradientTo)),
    )
  }
  if (options.outline.width > 0) {
    const silhouette = outlineAlpha(distance, options.outline.width)
    compositeOver(out, tintAlpha(silhouette, width, height, hexToRgb(options.outline.color)))
  }
  compositeOver(out, cutout)
  return out
}
