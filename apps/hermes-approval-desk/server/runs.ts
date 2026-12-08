import type { Brief, DeskEvent } from '../src/shared/events'
import { ApprovalGate, type Decision } from '../src/shared/approval'

export type EventListener = (event: DeskEvent) => void

/**
 * One desk run: an in-memory event log plus live subscribers and the
 * approval gate adapters block on. SSE clients replay the log on connect,
 * then receive live events.
 */
export class Run {
  readonly id: string
  readonly mode: 'mock' | 'live'
  readonly briefs: Brief[]
  readonly gate = new ApprovalGate()
  readonly events: DeskEvent[] = []
  private listeners = new Set<EventListener>()
  private seq = 0
  done = false

  constructor(id: string, mode: 'mock' | 'live', briefs: Brief[]) {
    this.id = id
    this.mode = mode
    this.briefs = briefs
  }

  emit(partial: Omit<DeskEvent, 'id' | 'runId' | 'ts'>): DeskEvent {
    const event = {
      ...partial,
      id: `ev-${++this.seq}`,
      runId: this.id,
      ts: Date.now(),
    } as DeskEvent
    this.events.push(event)
    if (event.type === 'run.completed' || event.type === 'error') this.done = true
    for (const listener of this.listeners) listener(event)
    return event
  }

  subscribe(listener: EventListener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  decide(approvalId: string, decision: Decision): boolean {
    return this.gate.decide(approvalId, decision)
  }
}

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
