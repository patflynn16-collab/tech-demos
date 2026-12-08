import type { Run } from './runs'
import type { Brief } from '../src/shared/events'

/**
 * Live adapter: bridges a desk run to a locally running Hermes Agent
 * (NousResearch/hermes-agent) through its API server.
 *
 * Interface used (documented in website/docs/user-guide/features/api-server.md
 * of the hermes-agent repo, v1.0.0):
 *   - GET  /health                        → liveness probe (no auth)
 *   - GET  /v1/capabilities               → feature discovery (run_approval, run_events_sse)
 *   - POST /v1/runs {input}               → {run_id}
 *   - GET  /v1/runs/{id}/events           → SSE: message.delta, message.interim,
 *                                            tool.started, tool.completed,
 *                                            approval.request, run.completed/failed/…
 *   - GET  /v1/runs/{id}                  → status + pending_controls (prompt_id,
 *                                            execution_generation) while parked
 *                                            in waiting_for_approval
 *   - POST /v1/runs/{id}/approval         → {request_id, execution_generation, choice}
 *                                            choice "once" runs the tool, "deny" blocks it
 *
 * Which tool calls pause is decided by Hermes' own approval policy
 * (dangerous-command approval; `/approvals manual|smart|off`), not by this
 * desk — the desk surfaces those pauses and answers them.
 */

export interface HermesConfig {
  baseUrl: string
  apiKey: string | undefined
}

export interface HermesStatus {
  reachable: boolean
  authenticated: boolean
  features: Record<string, unknown>
  detail: string
}

export function hermesConfig(): HermesConfig {
  return {
    baseUrl: process.env.HERMES_BASE_URL ?? 'http://127.0.0.1:8642',
    apiKey: process.env.HERMES_API_KEY,
  }
}

export async function detectHermes(config: HermesConfig): Promise<HermesStatus> {
  const none: HermesStatus = {
    reachable: false,
    authenticated: false,
    features: {},
    detail: `No Hermes gateway at ${config.baseUrl}. Mock mode active.`,
  }
  try {
    const health = await fetch(`${config.baseUrl}/health`, {
      signal: AbortSignal.timeout(1500),
    })
    if (!health.ok) return none
  } catch {
    return none
  }

  if (!config.apiKey) {
    return {
      reachable: true,
      authenticated: false,
      features: {},
      detail: 'Hermes gateway found, but HERMES_API_KEY is not set. Mock mode active.',
    }
  }

  try {
    const caps = await fetch(`${config.baseUrl}/v1/capabilities`, {
      headers: { Authorization: `Bearer ${config.apiKey}` },
      signal: AbortSignal.timeout(1500),
    })
    if (!caps.ok) {
      return {
        reachable: true,
        authenticated: false,
        features: {},
        detail: `Hermes rejected the API key (HTTP ${caps.status}). Mock mode active.`,
      }
    }
    const body = (await caps.json()) as { features?: Record<string, unknown> }
    return {
      reachable: true,
      authenticated: true,
      features: body.features ?? {},
      detail: 'Hermes gateway connected. Live mode available.',
    }
  } catch {
    return {
      reachable: true,
      authenticated: false,
      features: {},
      detail: 'Hermes gateway found but /v1/capabilities failed. Mock mode active.',
    }
  }
}

export interface SseEvent {
  event: string
  data: unknown
}

/**
 * Minimal SSE parser; skips `: keepalive` comment lines per the Hermes docs.
 *
 * Hermes v1.0.0 emits frames as `id: N` + `data: {"event":"tool.started",…}`
 * with NO `event:` line (`_sse_frame` in gateway/platforms/api_server.py), so
 * when a frame has no `event:` line — or only the SSE default "message" —
 * the type comes from the `event` field inside the JSON payload. Explicit
 * `event:` lines are still honored.
 */
export async function* parseSse(body: ReadableStream<Uint8Array>): AsyncGenerator<SseEvent> {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += value
    let sep: number
    while ((sep = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, sep)
      buffer = buffer.slice(sep + 2)
      let eventName: string | null = null
      const dataLines: string[] = []
      for (const line of block.split('\n')) {
        if (line.startsWith(':')) continue
        if (line.startsWith('event:')) eventName = line.slice(6).trim()
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
      }
      if (dataLines.length === 0) continue
      const raw = dataLines.join('\n')
      let data: unknown = raw
      try {
        data = JSON.parse(raw)
      } catch {
        // keep as string
      }
      let event = eventName ?? 'message'
      if (eventName === null || eventName === 'message') {
        const embedded = asRecord(data).event
        if (typeof embedded === 'string' && embedded) event = embedded
      }
      yield { event, data }
    }
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

export async function runLive(run: Run, config: HermesConfig): Promise<void> {
  run.emit({ type: 'run.started', briefId: null, mode: 'live', briefs: run.briefs })
  const headers = {
    Authorization: `Bearer ${config.apiKey}`,
    'Content-Type': 'application/json',
  }

  try {
    for (const brief of run.briefs) {
      run.emit({ type: 'brief.started', briefId: brief.id, title: brief.title })
      await runBrief(run, brief, config, headers)
    }
    run.emit({
      type: 'run.completed',
      briefId: null,
      status: 'completed',
      summary: 'All briefs handed to Hermes have finished.',
    })
  } catch (err) {
    run.emit({
      type: 'error',
      briefId: null,
      message: err instanceof Error ? err.message : String(err),
    })
    run.emit({
      type: 'run.completed',
      briefId: null,
      status: 'failed',
      summary: 'Live run aborted; see the error above.',
    })
  } finally {
    run.gate.denyAll()
  }
}

async function runBrief(
  run: Run,
  brief: Brief,
  config: HermesConfig,
  headers: Record<string, string>,
): Promise<void> {
  const create = await fetch(`${config.baseUrl}/v1/runs`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ input: brief.prompt }),
  })
  if (!create.ok) {
    throw new Error(`Hermes refused the run (HTTP ${create.status}): ${await create.text()}`)
  }
  const { run_id: hermesRunId } = (await create.json()) as { run_id: string }

  const events = await fetch(`${config.baseUrl}/v1/runs/${hermesRunId}/events`, {
    headers: { Authorization: headers.Authorization },
  })
  if (!events.ok || !events.body) {
    throw new Error(`Could not subscribe to Hermes run events (HTTP ${events.status}).`)
  }

  let callSeq = 0
  const openCalls = new Map<string, string[]>() // tool name -> pending callIds
  let textBuffer = ''
  const flushText = () => {
    const text = textBuffer.trim()
    textBuffer = ''
    if (text) run.emit({ type: 'step', briefId: brief.id, text })
  }

  for await (const { event, data } of parseSse(events.body)) {
    const payload = asRecord(data)
    switch (event) {
      case 'message.delta': {
        textBuffer += str(payload.text ?? payload.delta ?? payload.content)
        if (textBuffer.length > 400) flushText()
        break
      }
      case 'message.interim': {
        if (payload.already_streamed !== true) {
          const text = str(payload.text)
          if (text) run.emit({ type: 'step', briefId: brief.id, text })
        }
        break
      }
      case 'tool.started': {
        flushText()
        const tool = str(payload.tool, 'tool')
        const callId = `live-call-${++callSeq}`
        const queue = openCalls.get(tool) ?? []
        queue.push(callId)
        openCalls.set(tool, queue)
        run.emit({
          type: 'tool.call',
          briefId: brief.id,
          callId,
          tool,
          args: { preview: str(payload.preview) },
          requiresApproval: false,
        })
        break
      }
      case 'tool.completed': {
        const tool = str(payload.tool, 'tool')
        const queue = openCalls.get(tool) ?? []
        const callId = queue.shift() ?? `live-call-${++callSeq}`
        const preview = str(payload.preview)
        run.emit({
          type: 'tool.result',
          briefId: brief.id,
          callId,
          tool,
          ok: payload.error !== true,
          blocked: preview.startsWith('BLOCKED'),
          preview,
        })
        break
      }
      case 'approval.request': {
        flushText()
        await handleApproval(run, brief, hermesRunId, payload, config, headers)
        break
      }
      case 'run.completed': {
        flushText()
        run.emit({
          type: 'brief.completed',
          briefId: brief.id,
          summary: str(payload.output, 'Hermes finished this brief.'),
        })
        return
      }
      case 'run.failed':
      case 'run.cancelled':
      case 'run.interrupted': {
        flushText()
        run.emit({
          type: 'error',
          briefId: brief.id,
          message: `Hermes run ${event.split('.')[1]}: ${str(payload.error, 'no detail')}`,
        })
        return
      }
      default:
        break
    }
  }
  flushText()
}

/** Hermes auto-denies unattended approval prompts after this long. */
export const HERMES_APPROVAL_TIMEOUT_MS = 300_000

export interface ApprovalRequestInfo {
  requestId: string
  generation: number
  tool: string
  command: string
  reason: string
  /** What the desk shows on the approval card, under the reason. */
  args: Record<string, unknown>
}

/**
 * Maps a Hermes v1.0.0 `approval.request` payload onto the desk's card.
 * Hermes carries the gated action as `command` + `description`
 * (approval/gateway_wait.py); older/other shapes used `tool` / `preview` /
 * `reason`, which stay as fallbacks. `fallback` is the matching entry from
 * `pending_controls` on the run status, used only for fields the event lacks.
 */
export function mapApprovalRequest(
  eventPayload: Record<string, unknown>,
  fallback: Record<string, unknown> = {},
): ApprovalRequestInfo {
  const pick = (key: string): unknown => eventPayload[key] ?? fallback[key]

  const requestId = str(pick('request_id') ?? pick('prompt_id'))
  const rawGeneration = pick('execution_generation')
  const generation = typeof rawGeneration === 'number' ? rawGeneration : 0
  const command = str(pick('command') ?? pick('preview'))
  const tool = str(pick('tool'), command ? 'terminal' : 'gated action')
  const reason = str(
    pick('description') ?? pick('reason'),
    command
      ? `Hermes flagged this command as dangerous and paused before running it.`
      : `Hermes paused: "${tool}" is gated by its approval policy.`,
  )
  return {
    requestId,
    generation,
    tool,
    command,
    reason,
    args: command ? { command } : {},
  }
}

/** The exact body `POST /v1/runs/{id}/approval` expects — nothing more. */
export function approvalDecisionBody(
  info: Pick<ApprovalRequestInfo, 'requestId' | 'generation'>,
  decision: 'allow' | 'deny',
): { request_id: string; execution_generation: number; choice: 'once' | 'deny' } {
  return {
    request_id: info.requestId,
    execution_generation: info.generation,
    choice: decision === 'allow' ? 'once' : 'deny',
  }
}

async function handleApproval(
  run: Run,
  brief: Brief,
  hermesRunId: string,
  eventPayload: Record<string, unknown>,
  config: HermesConfig,
  headers: Record<string, string>,
): Promise<void> {
  // The approval.request event itself carries request_id +
  // execution_generation. Only if it somehow lacks them, fall back to
  // `pending_controls` on the run status.
  let fallback: Record<string, unknown> = {}
  if (eventPayload.request_id === undefined && eventPayload.prompt_id === undefined) {
    const status = await fetch(`${config.baseUrl}/v1/runs/${hermesRunId}`, {
      headers: { Authorization: headers.Authorization },
    })
    if (status.ok) {
      const body = asRecord(await status.json())
      const controls = body.pending_controls
      if (Array.isArray(controls) && controls.length > 0) {
        fallback = asRecord(controls[0])
      }
    }
  }

  const info = mapApprovalRequest(eventPayload, fallback)
  const approvalId = `live-appr-${info.requestId || Date.now()}`
  const callId = `live-gated-${info.requestId || Date.now()}`
  run.emit({
    type: 'approval.request',
    briefId: brief.id,
    approvalId,
    callId,
    tool: info.tool,
    args: info.args,
    reason: info.reason,
  })

  // Hermes auto-denies an unanswered prompt after 300s; mirror that locally
  // so the card doesn't hang forever waiting for a click.
  const pending = run.gate.wait(approvalId, callId, info.tool)
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    run.gate.decide(approvalId, 'deny')
  }, HERMES_APPROVAL_TIMEOUT_MS)
  const { decision } = await pending
  clearTimeout(timer)
  run.emit({ type: 'approval.decision', briefId: brief.id, approvalId, callId, decision })

  if (timedOut) {
    run.emit({
      type: 'step',
      briefId: brief.id,
      text:
        'No decision arrived within 300 seconds. Hermes auto-denies unattended approvals ' +
        'after 300s, so this action was denied and the agent moves on without it.',
    })
    return
  }

  const resp = await fetch(`${config.baseUrl}/v1/runs/${hermesRunId}/approval`, {
    method: 'POST',
    headers,
    body: JSON.stringify(approvalDecisionBody(info, decision)),
  })
  if (resp.status === 409) {
    run.emit({
      type: 'step',
      briefId: brief.id,
      text:
        'Hermes reported this approval as stale (HTTP 409): it was already resolved — ' +
        'most likely auto-denied after the 300s timeout or decided elsewhere. ' +
        'The run continues with that earlier outcome.',
    })
  } else if (!resp.ok) {
    run.emit({
      type: 'error',
      briefId: brief.id,
      message: `Hermes rejected the approval decision (HTTP ${resp.status}): ${await resp.text()}`,
    })
  }
}
