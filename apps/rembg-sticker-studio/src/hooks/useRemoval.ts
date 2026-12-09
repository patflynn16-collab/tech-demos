import { useCallback, useEffect, useRef, useState } from 'react'
import type { RemovalResponse } from '@/worker/removal.worker'

export interface RemovalProgress {
  /** 'download' while fetching model/wasm files, 'inference' while computing. */
  stage: 'download' | 'inference'
  /** 0..1 for downloads; indeterminate (-1) during inference. */
  fraction: number
}

interface PendingJob {
  resolve: (blob: Blob) => void
  reject: (error: Error) => void
}

/** Owns the removal worker and exposes a promise-based removeBackground. */
export function useRemoval() {
  const workerRef = useRef<Worker | null>(null)
  const jobsRef = useRef(new Map<number, PendingJob>())
  const nextIdRef = useRef(1)
  const downloadsRef = useRef(new Map<string, { current: number; total: number }>())
  const [progress, setProgress] = useState<RemovalProgress | null>(null)

  useEffect(() => {
    const worker = new Worker(new URL('../worker/removal.worker.ts', import.meta.url), { type: 'module' })
    workerRef.current = worker
    worker.onmessage = (event: MessageEvent<RemovalResponse>) => {
      const msg = event.data
      const job = jobsRef.current.get(msg.id)
      if (msg.type === 'progress') {
        if (msg.key.startsWith('fetch:')) {
          downloadsRef.current.set(msg.key, { current: msg.current, total: msg.total })
          let current = 0
          let total = 0
          for (const d of downloadsRef.current.values()) {
            current += d.current
            total += d.total
          }
          const done = total > 0 && current >= total
          setProgress(done ? { stage: 'inference', fraction: -1 } : { stage: 'download', fraction: total ? current / total : 0 })
        } else {
          setProgress({ stage: 'inference', fraction: -1 })
        }
        return
      }
      jobsRef.current.delete(msg.id)
      setProgress(null)
      if (!job) return
      if (msg.type === 'done') job.resolve(msg.blob)
      else job.reject(new Error(msg.message))
    }
    worker.onerror = (event) => {
      for (const job of jobsRef.current.values()) job.reject(new Error(event.message || 'Worker error'))
      jobsRef.current.clear()
      setProgress(null)
    }
    return () => {
      worker.terminate()
      workerRef.current = null
    }
  }, [])

  const remove = useCallback((blob: Blob): Promise<Blob> => {
    const worker = workerRef.current
    if (!worker) return Promise.reject(new Error('Worker not ready'))
    const id = nextIdRef.current++
    setProgress({ stage: 'download', fraction: 0 })
    return new Promise<Blob>((resolve, reject) => {
      jobsRef.current.set(id, { resolve, reject })
      worker.postMessage({ id, blob })
    })
  }, [])

  return { remove, progress }
}
