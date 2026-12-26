/**
 * WebGL context-loss plumbing, kept framework-free so the recovery
 * behaviour can be smoke-tested with `bun test` against a plain
 * EventTarget (no GPU required).
 */

export interface ContextLossCallbacks {
  onLost?: () => void
  onRestored?: () => void
}

/**
 * Attach `webglcontextlost` / `webglcontextrestored` handlers to a canvas
 * (or any EventTarget). Calling `preventDefault()` on the lost event is
 * what tells the browser we intend to restore the context — without it
 * `webglcontextrestored` never fires.
 *
 * Returns a detach function for unmount/swap cleanup.
 */
export function attachContextLossHandlers(
  target: EventTarget,
  callbacks: ContextLossCallbacks,
): () => void {
  const handleLost = (event: Event) => {
    event.preventDefault()
    callbacks.onLost?.()
  }
  const handleRestored = () => {
    callbacks.onRestored?.()
  }
  target.addEventListener('webglcontextlost', handleLost)
  target.addEventListener('webglcontextrestored', handleRestored)
  return () => {
    target.removeEventListener('webglcontextlost', handleLost)
    target.removeEventListener('webglcontextrestored', handleRestored)
  }
}

export type ContextState = 'ok' | 'lost' | 'restored'

/** Pure transition table for the recovery banner state machine. */
export function nextContextState(
  current: ContextState,
  event: 'lost' | 'restored' | 'settle',
): ContextState {
  switch (event) {
    case 'lost':
      return 'lost'
    case 'restored':
      return current === 'lost' ? 'restored' : current
    case 'settle':
      return current === 'restored' ? 'ok' : current
  }
}
