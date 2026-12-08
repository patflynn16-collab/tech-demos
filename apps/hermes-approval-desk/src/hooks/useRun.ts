import { useCallback, useEffect, useRef, useState } from 'react'
import { parseDeskEvent, type Brief, type DeskEvent } from '@/shared/events'
import type { Run } from '@/shared/run'
import { createRun, sendDecision } from '@/lib/api'
import { startLocalRun } from '@/lib/local-run'
import { STATIC_DEMO } from '@/lib/static-demo'

export interface RunState {
  runId: string | null
  mode: 'mock' | 'live' | null
  events: DeskEvent[]
  running: boolean
  error: string | null
}

const initial: RunState = { runId: null, mode: null, events: [], running: false, error: null }

export function useRun() {
  const [state, setState] = useState<RunState>(initial)
  const sourceRef = useRef<EventSource | null>(null)
  const localRunRef = useRef<Run | null>(null)

  useEffect(
    () => () => {
      sourceRef.current?.close()
      localRunRef.current?.gate.denyAll()
    },
    [],
  )

  const start = useCallback(async (briefs: Brief[], mode?: 'mock' | 'live') => {
    sourceRef.current?.close()
    localRunRef.current?.gate.denyAll()
    localRunRef.current = null
    setState({ ...initial, running: true })

    if (STATIC_DEMO) {
      // Hosted static build: no bridge server, so the mock replay runs
      // right here in the browser against the same engine.
      const run = startLocalRun(briefs, (event) => {
        setState((s) => {
          const done = event.type === 'run.completed' || event.type === 'error'
          return { ...s, events: [...s.events, event], running: s.running && !done }
        })
      })
      localRunRef.current = run
      setState((s) => ({ ...s, runId: run.id, mode: 'mock' }))
      return
    }

    try {
      const { runId, mode: actualMode } = await createRun(briefs, mode)
      setState((s) => ({ ...s, runId, mode: actualMode }))

      const source = new EventSource(`/api/runs/${runId}/events`)
      sourceRef.current = source
      source.onmessage = (msg) => {
        try {
          const event = parseDeskEvent(JSON.parse(msg.data))
          setState((s) => {
            const done = event.type === 'run.completed' || event.type === 'error'
            return { ...s, events: [...s.events, event], running: s.running && !done }
          })
          if (event.type === 'run.completed') source.close()
        } catch (err) {
          console.error('bad event from stream', err)
        }
      }
      source.onerror = () => {
        setState((s) => (s.running ? { ...s, running: false, error: 'Event stream closed.' } : s))
        source.close()
      }
    } catch (err) {
      setState((s) => ({
        ...s,
        running: false,
        error: err instanceof Error ? err.message : String(err),
      }))
    }
  }, [])

  const decide = useCallback(
    async (approvalId: string, decision: 'allow' | 'deny') => {
      if (localRunRef.current) {
        localRunRef.current.decide(approvalId, decision)
        return
      }
      if (!state.runId) return
      await sendDecision(state.runId, approvalId, decision)
    },
    [state.runId],
  )

  const reset = useCallback(() => {
    sourceRef.current?.close()
    localRunRef.current?.gate.denyAll()
    localRunRef.current = null
    setState(initial)
  }, [])

  return { ...state, start, decide, reset }
}

/** Approvals that have a request event but no decision event yet. */
export function pendingApprovals(events: DeskEvent[]): Set<string> {
  const pending = new Set<string>()
  for (const event of events) {
    if (event.type === 'approval.request') pending.add(event.approvalId)
    if (event.type === 'approval.decision') pending.delete(event.approvalId)
  }
  return pending
}
