import type { Run } from './runs'
import { runMockReplay } from '../src/shared/mock-replay'

/**
 * Server entry point for the mock replay. The engine itself lives in
 * src/shared/mock-replay.ts so the hosted static build can run the same
 * replay in the browser. Pacing is overridable via env for tests.
 */
export function runMock(run: Run): Promise<void> {
  return runMockReplay(run, Number(process.env.MOCK_SPEED ?? '1'))
}
