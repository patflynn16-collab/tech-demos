import { useCallback, useRef, useState } from 'react'
import { ImagePlus } from 'lucide-react'
import { cn } from '@/lib/utils'

interface DropzoneProps {
  onFile: (file: File | Blob) => void
  disabled?: boolean
}

const ACCEPT = ['image/jpeg', 'image/png', 'image/webp']

export function Dropzone({ onFile, disabled }: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const handleFiles = useCallback(
    (files: FileList | null) => {
      if (disabled || !files) return
      const file = Array.from(files).find((f) => ACCEPT.includes(f.type))
      if (file) onFile(file)
    },
    [onFile, disabled],
  )

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => {
        e.preventDefault()
        if (!disabled) setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        handleFiles(e.dataTransfer.files)
      }}
      className={cn(
        'flex w-full flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors',
        dragging ? 'border-primary bg-accent' : 'border-border hover:border-ring hover:bg-accent/50',
        disabled && 'pointer-events-none opacity-60',
      )}
    >
      <ImagePlus className="size-8 text-muted-foreground" aria-hidden />
      <div>
        <p className="text-sm font-medium">Drop a photo, click to browse, or paste</p>
        <p className="mt-1 text-xs text-muted-foreground">JPG, PNG or WebP · processed entirely in your browser</p>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT.join(',')}
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files)
          e.target.value = ''
        }}
      />
    </button>
  )
}
