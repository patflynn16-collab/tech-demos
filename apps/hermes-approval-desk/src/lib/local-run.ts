import { Run, type EventListener } from '@/shared/run'
import { runMockReplay } from '@/shared/mock-replay'
import type { Brief } from '@/shared/events'

let counter = 0

/**
 * Runs the mock replay entirely in the browser for the hosted static build.
 * The listener is subscribed before the replay starts so no event is missed.
 */
export function startLocalRun(briefs: Brief[], listener: EventListener): Run {
  const run = new Run(`local-${Date.now().toString(36)}-${++counter}`, 'mock', briefs)
  run.subscribe(listener)
  runMockReplay(run).catch((err) => {
    if (!run.done) {
      run.emit({ type: 'error', briefId: null, message: String(err) })
      run.emit({
        type: 'run.completed',
        briefId: null,
        status: 'failed',
        summary: 'The in-browser replay crashed; see the error above.',
      })
    }
  })
  return run
}
