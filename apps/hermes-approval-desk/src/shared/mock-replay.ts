import fixture from './fixtures/sample-run.json'
import type { Run } from './run'
import { approvalReason, requiresApproval } from './approval'
import type { Brief } from './events'

interface StepItem {
  kind: 'step'
  delayMs: number
  text: string
}

interface ToolItem {
  kind: 'tool'
  delayMs: number
  tool: string
  args: Record<string, unknown>
  ok: boolean
  resultPreview: string
  deniedStep?: string
}

type ScriptItem = StepItem | ToolItem

interface Segment {
  id: string
  items: ScriptItem[]
  summary: string
}

const segments = fixture.segments as Segment[]
const soloSegment = segments.find((s) => s.id === fixture.soloSegment) ?? segments[0]

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function fill(template: string, brief: Brief): string {
  return template.replaceAll('{{title}}', brief.title).replaceAll('{{prompt}}', brief.prompt)
}

function fillArgs(args: Record<string, unknown>, brief: Brief): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(args)) {
    out[key] = typeof value === 'string' ? fill(value, brief) : value
  }
  return out
}

function segmentFor(index: number, total: number): Segment {
  if (total === 1) return soloSegment
  return segments[index % segments.length]
}

/**
 * Replays the bundled sample run, one scripted segment per brief, pausing
 * at every command / file-write tool call until the operator decides.
 * Pure TypeScript: the Bun bridge runs it on the server and the hosted
 * static build runs it directly in the browser.
 *
 * `speed` scales every delay (0 makes the replay instant, used in tests).
 */
export async function runMockReplay(run: Run, speed = 1): Promise<void> {
  run.emit({ type: 'run.started', briefId: null, mode: 'mock', briefs: run.briefs })
  let denies = 0
  let callSeq = 0

  for (const [index, brief] of run.briefs.entries()) {
    const segment = segmentFor(index, run.briefs.length)
    run.emit({ type: 'brief.started', briefId: brief.id, title: brief.title })

    for (const item of segment.items) {
      await sleep(item.delayMs * speed)
      if (item.kind === 'step') {
        run.emit({ type: 'step', briefId: brief.id, text: fill(item.text, brief) })
        continue
      }

      const callId = `call-${++callSeq}`
      const args = fillArgs(item.args, brief)
      const gated = requiresApproval(item.tool)
      run.emit({
        type: 'tool.call',
        briefId: brief.id,
        callId,
        tool: item.tool,
        args,
        requiresApproval: gated,
      })

      let blocked = false
      if (gated) {
        const approvalId = `appr-${callId}`
        run.emit({
          type: 'approval.request',
          briefId: brief.id,
          approvalId,
          callId,
          tool: item.tool,
          args,
          reason: approvalReason(item.tool, args),
        })
        const { decision, blocked: denied } = await run.gate.wait(approvalId, callId, item.tool)
        run.emit({ type: 'approval.decision', briefId: brief.id, approvalId, callId, decision })
        blocked = denied
      }

      if (blocked) {
        denies += 1
        run.emit({
          type: 'tool.result',
          briefId: brief.id,
          callId,
          tool: item.tool,
          ok: false,
          blocked: true,
          preview: 'BLOCKED: denied by operator at the approval desk.',
        })
        if (item.deniedStep) {
          await sleep(400 * speed)
          run.emit({ type: 'step', briefId: brief.id, text: fill(item.deniedStep, brief) })
        }
        continue
      }

      await sleep(500 * speed)
      run.emit({
        type: 'tool.result',
        briefId: brief.id,
        callId,
        tool: item.tool,
        ok: item.ok,
        blocked: false,
        preview: fill(item.resultPreview, brief),
      })
    }

    await sleep(500 * speed)
    run.emit({ type: 'brief.completed', briefId: brief.id, summary: segment.summary })
  }

  await sleep(400 * speed)
  run.emit({
    type: 'run.completed',
    briefId: null,
    status: 'completed',
    summary:
      denies > 0
        ? `Sample run finished. ${denies} gated action${denies === 1 ? ' was' : 's were'} denied and skipped.`
        : 'Sample run finished. All gated actions were allowed.',
  })
}
