import { describe, expect, test } from 'bun:test'
import { DeskEventSchema, parseDeskEvent } from '../src/shared/events'

const base = { id: 'ev-1', runId: 'run-1', briefId: 'brief-1', ts: 1765000000000 }

describe('DeskEventSchema', () => {
  test('accepts every event type in the stream contract', () => {
    const samples = [
      {
        ...base,
        briefId: null,
        type: 'run.started',
        mode: 'mock',
        briefs: [{ id: 'brief-1', title: 'T', prompt: 'Do the thing' }],
      },
      { ...base, type: 'brief.started', title: 'T' },
      { ...base, type: 'step', text: 'Thinking…' },
      {
        ...base,
        type: 'tool.call',
        callId: 'c1',
        tool: 'terminal',
        args: { command: 'ls' },
        requiresApproval: true,
      },
      {
        ...base,
        type: 'approval.request',
        approvalId: 'a1',
        callId: 'c1',
        tool: 'terminal',
        args: { command: 'ls' },
        reason: 'Wants to run a command: ls',
      },
      { ...base, type: 'approval.decision', approvalId: 'a1', callId: 'c1', decision: 'deny' },
      {
        ...base,
        type: 'tool.result',
        callId: 'c1',
        tool: 'terminal',
        ok: false,
        blocked: true,
        preview: 'BLOCKED: denied by operator at the approval desk.',
      },
      { ...base, type: 'brief.completed', summary: 'done' },
      { ...base, briefId: null, type: 'run.completed', status: 'completed', summary: 'done' },
      { ...base, briefId: null, type: 'error', message: 'boom' },
    ]
    for (const sample of samples) {
      expect(() => parseDeskEvent(sample)).not.toThrow()
    }
  })

  test('rejects unknown event types', () => {
    expect(DeskEventSchema.safeParse({ ...base, type: 'tool.exploded' }).success).toBe(false)
  })

  test('rejects an approval decision outside allow/deny', () => {
    const result = DeskEventSchema.safeParse({
      ...base,
      type: 'approval.decision',
      approvalId: 'a1',
      callId: 'c1',
      decision: 'maybe',
    })
    expect(result.success).toBe(false)
  })

  test('rejects events missing required envelope fields', () => {
    expect(DeskEventSchema.safeParse({ type: 'step', text: 'hi' }).success).toBe(false)
    expect(
      DeskEventSchema.safeParse({ ...base, ts: 'not-a-number', type: 'step', text: 'hi' }).success,
    ).toBe(false)
  })

  test('requires at least one brief on run.started', () => {
    const result = DeskEventSchema.safeParse({
      ...base,
      briefId: null,
      type: 'run.started',
      mode: 'mock',
      briefs: [],
    })
    expect(result.success).toBe(false)
  })
})
