import { useCallback, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ChevronsLeftRight } from 'lucide-react'

interface CompareSliderProps {
  /** Object URL of the original image (the "before" side, shown on the left). */
  before: string
  /** width / height of the image, so both layers align exactly. */
  aspect: number
  /** The "after" layer (styled sticker preview). */
  children: ReactNode
}

/** Draggable before/after comparison. The checkerboard shows through transparency. */
export function CompareSlider({ before, aspect, children }: CompareSliderProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [pct, setPct] = useState(42)
  const [active, setActive] = useState(false)

  const updateFromPointer = useCallback((clientX: number) => {
    const el = containerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const next = ((clientX - rect.left) / rect.width) * 100
    setPct(Math.min(100, Math.max(0, next)))
  }, [])

  return (
    <div
      ref={containerRef}
      className="checkerboard relative w-full touch-none overflow-hidden rounded-xl border select-none"
      style={{ aspectRatio: aspect }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        setActive(true)
        updateFromPointer(e.clientX)
      }}
      onPointerMove={(e) => {
        if (active) updateFromPointer(e.clientX)
      }}
      onPointerUp={() => setActive(false)}
      onPointerCancel={() => setActive(false)}
    >
      <div className="absolute inset-0">{children}</div>
      <img
        src={before}
        alt="Original"
        draggable={false}
        className="absolute inset-0 h-full w-full object-cover"
        style={{ clipPath: `inset(0 ${100 - pct}% 0 0)` }}
      />
      <div className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.2)]" style={{ left: `${pct}%` }} />
      <div
        className="pointer-events-none absolute top-1/2 flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border bg-white text-neutral-700 shadow-md"
        style={{ left: `${pct}%` }}
      >
        <ChevronsLeftRight className="size-4" aria-hidden />
      </div>
      <span className="pointer-events-none absolute top-2 left-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white">
        Original
      </span>
      <span className="pointer-events-none absolute top-2 right-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white">
        Sticker
      </span>
    </div>
  )
}
