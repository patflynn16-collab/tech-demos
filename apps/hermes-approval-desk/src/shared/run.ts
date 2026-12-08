import type { Brief, DeskEvent } from './events'
import { ApprovalGate, type Decision } from './approval'

export type EventListener = (event: DeskEvent) => void

/** Omit that distributes over each member of the DeskEvent union. */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

export type DeskEventInput = DistributiveOmit<DeskEvent, 'id' | 'runId' | 'ts'>

/**
 * One desk run: an in-memory event log plus live subscribers and the
 * approval gate adapters block on. Pure TypeScript, so it powers both the
 * Bun bridge server (SSE) and the in-browser mock replay of the hosted
 * static build.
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

  emit(partial: DeskEventInput): DeskEvent {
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
