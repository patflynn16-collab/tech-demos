import { z } from 'zod'

/**
 * The desk's normalized event stream. Both adapters (mock and live Hermes)
 * emit these, so the UI renders one shape regardless of where a run executes.
 */

export const BriefSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  prompt: z.string().min(1),
})
export type Brief = z.infer<typeof BriefSchema>

const base = {
  id: z.string().min(1),
  runId: z.string().min(1),
  briefId: z.string().nullable(),
  ts: z.number(),
}

export const ToolArgsSchema = z.record(z.string(), z.unknown())

export const DeskEventSchema = z.discriminatedUnion('type', [
  z.object({
    ...base,
    type: z.literal('run.started'),
    mode: z.enum(['mock', 'live']),
    briefs: z.array(BriefSchema).min(1),
  }),
  z.object({
    ...base,
    type: z.literal('brief.started'),
    title: z.string(),
  }),
  z.object({
    ...base,
    type: z.literal('step'),
    text: z.string().min(1),
  }),
  z.object({
    ...base,
    type: z.literal('tool.call'),
    callId: z.string().min(1),
    tool: z.string().min(1),
    args: ToolArgsSchema,
    requiresApproval: z.boolean(),
  }),
  z.object({
    ...base,
    type: z.literal('approval.request'),
    approvalId: z.string().min(1),
    callId: z.string().min(1),
    tool: z.string().min(1),
    args: ToolArgsSchema,
    reason: z.string(),
  }),
  z.object({
    ...base,
    type: z.literal('approval.decision'),
    approvalId: z.string().min(1),
    callId: z.string().min(1),
    decision: z.enum(['allow', 'deny']),
  }),
  z.object({
    ...base,
    type: z.literal('tool.result'),
    callId: z.string().min(1),
    tool: z.string().min(1),
    ok: z.boolean(),
    blocked: z.boolean(),
    preview: z.string(),
  }),
  z.object({
    ...base,
    type: z.literal('brief.completed'),
    summary: z.string(),
  }),
  z.object({
    ...base,
    type: z.literal('run.completed'),
    status: z.enum(['completed', 'failed', 'cancelled']),
    summary: z.string(),
  }),
  z.object({
    ...base,
    type: z.literal('error'),
    message: z.string().min(1),
  }),
])

export type DeskEvent = z.infer<typeof DeskEventSchema>
export type DeskEventType = DeskEvent['type']

export function parseDeskEvent(raw: unknown): DeskEvent {
  return DeskEventSchema.parse(raw)
}
