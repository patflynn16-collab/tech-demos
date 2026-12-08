/**
 * Approval gate: decides which tool calls pause for a human, and holds
 * pending decisions so an adapter can await Allow / Deny. Deny always
 * resolves to blocked=true; the gated action must not run.
 */

export type Decision = 'allow' | 'deny'

const COMMAND_TOOLS = new Set([
  'terminal',
  'bash',
  'shell',
  'exec',
  'execute',
  'run_command',
  'command',
])

const FILE_WRITE_TOOLS = new Set([
  'write_file',
  'edit_file',
  'create_file',
  'append_file',
  'delete_file',
  'move_file',
  'str_replace',
  'apply_patch',
])

export function requiresApproval(tool: string): boolean {
  const name = tool.toLowerCase()
  return COMMAND_TOOLS.has(name) || FILE_WRITE_TOOLS.has(name)
}

export function approvalReason(tool: string, args: Record<string, unknown>): string {
  const name = tool.toLowerCase()
  if (COMMAND_TOOLS.has(name)) {
    const cmd = typeof args.command === 'string' ? args.command : ''
    return cmd ? `Wants to run a command: ${cmd}` : 'Wants to run a terminal command.'
  }
  if (FILE_WRITE_TOOLS.has(name)) {
    const path = typeof args.path === 'string' ? args.path : ''
    return path ? `Wants to write to ${path}` : 'Wants to modify a file.'
  }
  return `Tool "${tool}" is gated by policy.`
}

interface PendingApproval {
  approvalId: string
  callId: string
  tool: string
  resolve: (decision: Decision) => void
}

export interface GateResult {
  decision: Decision
  blocked: boolean
}

export class ApprovalGate {
  private pending = new Map<string, PendingApproval>()

  /** Returns a promise that settles when decide() is called for this approval. */
  wait(approvalId: string, callId: string, tool: string): Promise<GateResult> {
    return new Promise<GateResult>((resolve) => {
      this.pending.set(approvalId, {
        approvalId,
        callId,
        tool,
        resolve: (decision) => resolve({ decision, blocked: decision === 'deny' }),
      })
    })
  }

  /** Resolve a pending approval. Returns false when the id is unknown or already settled. */
  decide(approvalId: string, decision: Decision): boolean {
    const entry = this.pending.get(approvalId)
    if (!entry) return false
    this.pending.delete(approvalId)
    entry.resolve(decision)
    return true
  }

  has(approvalId: string): boolean {
    return this.pending.has(approvalId)
  }

  pendingIds(): string[] {
    return [...this.pending.keys()]
  }

  /** Deny everything still pending (used when a run is cancelled). */
  denyAll(): void {
    for (const id of this.pendingIds()) this.decide(id, 'deny')
  }
}
