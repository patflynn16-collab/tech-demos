import { describe, expect, test } from 'bun:test'
import { ApprovalGate, approvalReason, requiresApproval } from '../src/shared/approval'

describe('requiresApproval', () => {
  test('command-running tools are gated', () => {
    for (const tool of ['terminal', 'bash', 'shell', 'exec', 'run_command', 'TERMINAL']) {
      expect(requiresApproval(tool)).toBe(true)
    }
  })

  test('file-writing tools are gated', () => {
    for (const tool of ['write_file', 'edit_file', 'delete_file', 'apply_patch']) {
      expect(requiresApproval(tool)).toBe(true)
    }
  })

  test('read-only tools pass through', () => {
    for (const tool of ['read_file', 'web_search', 'list_files', 'memory_lookup']) {
      expect(requiresApproval(tool)).toBe(false)
    }
  })
})

describe('approvalReason', () => {
  test('names the command and the file path', () => {
    expect(approvalReason('terminal', { command: 'rm -rf /tmp/x' })).toContain('rm -rf /tmp/x')
    expect(approvalReason('write_file', { path: 'notes/draft.md' })).toContain('notes/draft.md')
  })
})

describe('ApprovalGate', () => {
  test('allow resolves unblocked', async () => {
    const gate = new ApprovalGate()
    const pending = gate.wait('a1', 'c1', 'terminal')
    expect(gate.has('a1')).toBe(true)
    expect(gate.decide('a1', 'allow')).toBe(true)
    expect(await pending).toEqual({ decision: 'allow', blocked: false })
  })

  test('deny resolves blocked — the gated action must not run', async () => {
    const gate = new ApprovalGate()
    const pending = gate.wait('a2', 'c2', 'write_file')
    expect(gate.decide('a2', 'deny')).toBe(true)
    const result = await pending
    expect(result.decision).toBe('deny')
    expect(result.blocked).toBe(true)
  })

  test('unknown or already-settled approvals are refused', () => {
    const gate = new ApprovalGate()
    expect(gate.decide('nope', 'allow')).toBe(false)
    void gate.wait('a3', 'c3', 'terminal')
    expect(gate.decide('a3', 'deny')).toBe(true)
    expect(gate.decide('a3', 'allow')).toBe(false)
  })

  test('denyAll clears every pending approval as denied', async () => {
    const gate = new ApprovalGate()
    const p1 = gate.wait('a4', 'c4', 'terminal')
    const p2 = gate.wait('a5', 'c5', 'write_file')
    gate.denyAll()
    expect((await p1).blocked).toBe(true)
    expect((await p2).blocked).toBe(true)
    expect(gate.pendingIds()).toEqual([])
  })
})

describe('mock adapter honors Deny end to end', () => {
  test('a denied tool call produces a blocked result and no success result', async () => {
    process.env.MOCK_SPEED = '0'
    const [{ runMock }, { RunRegistry }] = await Promise.all([
      import('../server/mock-adapter'),
      import('../server/runs'),
    ])

    const registry = new RunRegistry()
    const run = registry.create('mock', [
      { id: 'brief-1', title: 'Solo brief', prompt: 'Do one gated thing' },
    ])

    const decisions: Array<'allow' | 'deny'> = ['deny', 'allow']
    run.subscribe((event) => {
      if (event.type === 'approval.request') {
        // Deny the first gated call (terminal), allow the second (write_file).
        queueMicrotask(() => run.decide(event.approvalId, decisions.shift() ?? 'allow'))
      }
    })

    await runMock(run)

    const requests = run.events.filter((e) => e.type === 'approval.request')
    expect(requests.length).toBeGreaterThanOrEqual(2)

    const deniedCallId = requests[0].callId
    const allowedCallId = requests[1].callId
    const results = run.events.filter((e) => e.type === 'tool.result')

    const deniedResults = results.filter((r) => r.callId === deniedCallId)
    expect(deniedResults).toHaveLength(1)
    expect(deniedResults[0].blocked).toBe(true)
    expect(deniedResults[0].ok).toBe(false)
    expect(deniedResults[0].preview).toStartWith('BLOCKED')

    const allowedResults = results.filter((r) => r.callId === allowedCallId)
    expect(allowedResults).toHaveLength(1)
    expect(allowedResults[0].blocked).toBe(false)
    expect(allowedResults[0].ok).toBe(true)

    const run_completed = run.events.find((e) => e.type === 'run.completed')
    expect(run_completed?.status).toBe('completed')
    expect(run_completed?.summary).toContain('denied')
  })
})
