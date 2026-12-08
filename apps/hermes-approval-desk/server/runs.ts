import type { Brief } from '../src/shared/events'
import { Run } from '../src/shared/run'

export { Run }
export type { EventListener } from '../src/shared/run'

export class RunRegistry {
  private runs = new Map<string, Run>()
  private counter = 0

  create(mode: 'mock' | 'live', briefs: Brief[]): Run {
    const id = `run-${Date.now().toString(36)}-${++this.counter}`
    const run = new Run(id, mode, briefs)
    this.runs.set(id, run)
    return run
  }

  get(id: string): Run | undefined {
    return this.runs.get(id)
  }
}
