import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, Loader2, RotateCcw, Scissors } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { CompareSlider } from '@/components/CompareSlider'
import { ControlsPanel } from '@/components/ControlsPanel'
import { Dropzone } from '@/components/Dropzone'
import { useRemoval } from '@/hooks/useRemoval'
import {
  DEFAULT_OPTIONS,
  type StickerLayers,
  type StickerOptions,
  buildLayers,
  canvasToBlob,
  decodeAndDownscale,
  rasterFromBlob,
  renderSticker,
} from '@/lib/render'

const SAMPLES = [
  { id: 'corgi', label: 'Corgi' },
  { id: 'cactus', label: 'Cactus' },
  { id: 'sneaker', label: 'Sneaker' },
]

type Phase = 'idle' | 'processing' | 'ready'

export default function App() {
  const { remove, progress } = useRemoval()
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<string | null>(null)
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null)
  const [layers, setLayers] = useState<StickerLayers | null>(null)
  const [options, setOptions] = useState<StickerOptions>(DEFAULT_OPTIONS)
  const previewRef = useRef<HTMLCanvasElement>(null)
  const renderPending = useRef(false)

  const processImage = useCallback(
    async (input: Blob) => {
      setPhase('processing')
      setError(null)
      setLayers(null)
      try {
        const { blob } = await decodeAndDownscale(input)
        setBeforeUrl((old) => {
          if (old) URL.revokeObjectURL(old)
          return URL.createObjectURL(blob)
        })
        const cutoutBlob = await remove(blob)
        const cutout = await rasterFromBlob(cutoutBlob)
        setLayers(buildLayers(cutout))
        setPhase('ready')
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
        setPhase('idle')
      }
    },
    [remove],
  )

  const loadSample = useCallback(
    async (id: string) => {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}samples/${id}.jpg`)
        if (!res.ok) throw new Error(`Could not load sample (${res.status})`)
        await processImage(await res.blob())
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
    },
    [processImage],
  )

  // Paste support.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'))
      if (file && phase !== 'processing') void processImage(file)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [processImage, phase])

  // Re-render the preview when the cutout or style options change (rAF-throttled).
  const latestRender = useRef({ layers, options })
  useEffect(() => {
    latestRender.current = { layers, options }
    if (!layers || renderPending.current) return
    renderPending.current = true
    requestAnimationFrame(() => {
      renderPending.current = false
      const { layers: l, options: o } = latestRender.current
      const canvas = previewRef.current
      if (!canvas || !l) return
      canvas.width = l.cutout.width
      canvas.height = l.cutout.height
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(renderSticker(l, o), 0, 0)
    })
  }, [layers, options])

  const download = useCallback(async () => {
    if (!layers) return
    const blob = await canvasToBlob(renderSticker(layers, options))
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'sticker.png'
    a.click()
    URL.revokeObjectURL(url)
  }, [layers, options])

  const reset = useCallback(() => {
    setPhase('idle')
    setError(null)
    setLayers(null)
    setBeforeUrl((old) => {
      if (old) URL.revokeObjectURL(old)
      return null
    })
  }, [])

  const aspect = layers ? layers.cutout.width / layers.cutout.height : 4 / 3

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-6 px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Scissors className="size-4" aria-hidden />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">rembg Sticker Studio</h1>
            <p className="text-xs text-muted-foreground">
              Background removal in the spirit of{' '}
              <a href="https://github.com/danielgatis/rembg" className="underline underline-offset-2" target="_blank" rel="noreferrer">
                rembg
              </a>
              , running as ISNet (ONNX/WASM) in your browser
            </p>
          </div>
        </div>
        <Badge variant="secondary">No upload — images stay on this device</Badge>
      </header>

      {error && (
        <Card className="border-destructive/50">
          <CardContent className="flex items-center justify-between gap-4 text-sm">
            <span className="text-destructive">{error}</span>
            <Button variant="outline" size="sm" onClick={reset}>
              Start over
            </Button>
          </CardContent>
        </Card>
      )}

      {phase !== 'ready' && (
        <Card>
          <CardContent className="space-y-4">
            <Dropzone onFile={processImage} disabled={phase === 'processing'} />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">No photo handy? Try a sample:</span>
              {SAMPLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  disabled={phase === 'processing'}
                  onClick={() => void loadSample(s.id)}
                  className="overflow-hidden rounded-lg border transition-opacity hover:opacity-80 disabled:opacity-50"
                >
                  <img
                    src={`${import.meta.env.BASE_URL}samples/${s.id}.jpg`}
                    alt={s.label}
                    className="h-14 w-20 object-cover"
                  />
                </button>
              ))}
            </div>
            {phase === 'processing' && (
              <div className="space-y-2 rounded-lg border bg-muted/40 p-4">
                <div className="flex items-center gap-2 text-sm">
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  {progress?.stage === 'download' ? (
                    <span>
                      Downloading the ISNet model ({Math.round((progress.fraction ?? 0) * 100)}%) — cached for next
                      time
                    </span>
                  ) : (
                    <span>Removing the background…</span>
                  )}
                </div>
                {progress?.stage === 'download' && <Progress value={Math.round(progress.fraction * 100)} />}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {phase === 'ready' && layers && beforeUrl && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-4">
            <CompareSlider before={beforeUrl} aspect={aspect}>
              <canvas ref={previewRef} className="h-full w-full" />
            </CompareSlider>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void download()}>
                <Download className="size-4" aria-hidden /> Download PNG
              </Button>
              <Button variant="outline" onClick={reset}>
                <RotateCcw className="size-4" aria-hidden /> New image
              </Button>
            </div>
          </div>
          <ControlsPanel options={options} onChange={setOptions} />
        </div>
      )}

      <footer className="mt-auto pt-4 text-xs text-muted-foreground">
        Powered by{' '}
        <a href="https://github.com/imgly/background-removal-js" className="underline underline-offset-2" target="_blank" rel="noreferrer">
          @imgly/background-removal
        </a>{' '}
        (AGPL-3.0, ISNet). Model weights stream from its CDN on first use; your photos never leave the browser.
      </footer>
    </div>
  )
}
