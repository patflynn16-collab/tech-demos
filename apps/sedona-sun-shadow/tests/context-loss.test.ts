/**
 * Context-loss recovery smoke test.
 *
 * Drives the exact handler wiring the app attaches to the WebGL canvas
 * through a simulated WEBGL_lose_context lose/restore cycle (the in-app
 * "Test GPU loss" button does the same via renderer.forceContextLoss())
 * and verifies:
 *   1. `preventDefault()` is called on `webglcontextlost` (required for
 *      the browser to ever fire `webglcontextrestored`),
 *   2. the fallback UI state machine shows the banner while lost and
 *      recovers cleanly after restore,
 *   3. detaching removes both listeners (no leaks on unmount/swap).
 */
import { describe, expect, test } from 'bun:test'
import {
  attachContextLossHandlers,
  nextContextState,
  type ContextState,
} from '../src/lib/context-loss'

function simulateLoseContext(target: EventTarget): Event {
  const event = new Event('webglcontextlost', { cancelable: true })
  target.dispatchEvent(event)
  return event
}

function simulateRestoreContext(target: EventTarget): void {
  target.dispatchEvent(new Event('webglcontextrestored'))
}

describe('context-loss recovery', () => {
  test('prevents default on webglcontextlost so restore can fire', () => {
    const canvas = new EventTarget()
    attachContextLossHandlers(canvas, {})
    const event = simulateLoseContext(canvas)
    expect(event.defaultPrevented).toBe(true)
  })

  test('full lose → restore cycle drives the fallback UI and recovers', () => {
    const canvas = new EventTarget()
    let state: ContextState = 'ok'
    attachContextLossHandlers(canvas, {
      onLost: () => {
        state = nextContextState(state, 'lost')
      },
      onRestored: () => {
        state = nextContextState(state, 'restored')
      },
    })

    // Simulated WEBGL_lose_context.loseContext()
    simulateLoseContext(canvas)
    expect(state).toBe('lost') // fallback overlay visible

    // Simulated WEBGL_lose_context.restoreContext()
    simulateRestoreContext(canvas)
    expect(state).toBe('restored')

    // Banner settle timer returns to normal rendering.
    state = nextContextState(state, 'settle')
    expect(state).toBe('ok')
  })

  test('a stray restore without a loss never shows recovery UI', () => {
    const canvas = new EventTarget()
    let state: ContextState = 'ok'
    attachContextLossHandlers(canvas, {
      onRestored: () => {
        state = nextContextState(state, 'restored')
      },
    })
    simulateRestoreContext(canvas)
    expect(state).toBe('ok')
  })

  test('detach removes both listeners', () => {
    const canvas = new EventTarget()
    let lost = 0
    let restored = 0
    const detach = attachContextLossHandlers(canvas, {
      onLost: () => {
        lost++
      },
      onRestored: () => {
        restored++
      },
    })
    simulateLoseContext(canvas)
    simulateRestoreContext(canvas)
    detach()
    const afterDetach = simulateLoseContext(canvas)
    simulateRestoreContext(canvas)
    expect(lost).toBe(1)
    expect(restored).toBe(1)
    expect(afterDetach.defaultPrevented).toBe(false)
  })
})
