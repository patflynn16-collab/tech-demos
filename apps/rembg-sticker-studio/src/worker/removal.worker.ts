/**
 * Background-removal Web Worker. Runs @imgly/background-removal (ISNet via
 * ONNX Runtime WASM) off the main thread so the UI stays responsive.
 *
 * Model weights and the WASM runtime are streamed from the library's default
 * CDN (staticimgly.com) on first use — they are ~40 MB and would exceed the
 * Cloudflare Pages 25 MB per-file limit if bundled. Nothing of the user's
 * image ever leaves the browser; only the model files are downloaded.
 */
import { removeBackground } from '@imgly/background-removal'

export interface RemovalRequest {
  id: number
  blob: Blob
}

export type RemovalResponse =
  | { id: number; type: 'progress'; key: string; current: number; total: number }
  | { id: number; type: 'done'; blob: Blob }
  | { id: number; type: 'error'; message: string }

self.onmessage = async (event: MessageEvent<RemovalRequest>) => {
  const { id, blob } = event.data
  const post = (msg: RemovalResponse) => self.postMessage(msg)
  try {
    const result = await removeBackground(blob, {
      device: 'cpu',
      model: 'isnet_fp16',
      output: { format: 'image/png', quality: 1 },
      progress: (key, current, total) => post({ id, type: 'progress', key, current, total }),
    })
    post({ id, type: 'done', blob: result })
  } catch (error) {
    post({ id, type: 'error', message: error instanceof Error ? error.message : String(error) })
  }
}
