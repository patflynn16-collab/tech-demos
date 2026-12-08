import type { Brief } from '@/shared/events'

export interface DeskStatus {
  mode: 'mock' | 'live'
  hermes: {
    reachable: boolean
    authenticated: boolean
    detail: string
    baseUrl: string
  }
}

/**
 * Which mode a new run should request. Live only when the bridge reported a
 * connected, authenticated Hermes gateway (the "Live · Hermes connected"
 * badge state); mock otherwise, including while the status fetch is still
 * pending or failed. `forceMock` keeps an explicit mock escape hatch.
 */
export function selectRunMode(
  status: DeskStatus | null,
  forceMock = false,
): 'mock' | 'live' {
  if (forceMock) return 'mock'
  return status?.mode === 'live' ? 'live' : 'mock'
}

export async function fetchStatus(): Promise<DeskStatus> {
  const res = await fetch('/api/status')
  if (!res.ok) throw new Error(`status ${res.status}`)
  return res.json()
}

export async function createRun(
  briefs: Brief[],
  mode?: 'mock' | 'live',
): Promise<{ runId: string; mode: 'mock' | 'live' }> {
  const res = await fetch('/api/runs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ briefs, mode }),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.detail ?? body.error ?? `HTTP ${res.status}`)
  }
  return res.json()
}

export async function sendDecision(
  runId: string,
  approvalId: string,
  decision: 'allow' | 'deny',
): Promise<void> {
  const res = await fetch(`/api/runs/${runId}/approvals/${approvalId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision }),
  })
  if (!res.ok && res.status !== 409) {
    throw new Error(`decision failed: HTTP ${res.status}`)
  }
}
