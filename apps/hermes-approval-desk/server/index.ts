import { RunRegistry } from './runs'
import { runMock } from './mock-adapter'
import { detectHermes, hermesConfig, runLive } from './live-adapter'
import { BriefSchema } from '../src/shared/events'
import { z } from 'zod'

const PORT = Number(process.env.DESK_PORT ?? '8787')
const registry = new RunRegistry()

const CreateRunSchema = z.object({
  briefs: z.array(BriefSchema).min(1).max(5),
  mode: z.enum(['mock', 'live']).optional(),
})

const DecisionSchema = z.object({ decision: z.enum(['allow', 'deny']) })

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const server = Bun.serve({
  port: PORT,
  idleTimeout: 0,
  routes: {
    '/api/status': {
      GET: async () => {
        const config = hermesConfig()
        const hermes = await detectHermes(config)
        return json({
          mode: hermes.authenticated ? 'live' : 'mock',
          hermes: { ...hermes, baseUrl: config.baseUrl },
        })
      },
    },

    '/api/runs': {
      POST: async (req) => {
        const parsed = CreateRunSchema.safeParse(await req.json().catch(() => null))
        if (!parsed.success) {
          return json({ error: 'Invalid request', detail: parsed.error.issues }, 400)
        }
        const { briefs, mode: requestedMode } = parsed.data

        const config = hermesConfig()
        const hermes = await detectHermes(config)
        const mode =
          requestedMode === 'live' && hermes.authenticated
            ? 'live'
            : requestedMode === 'live'
              ? null
              : 'mock'
        if (mode === null) {
          return json({ error: 'Live mode unavailable', detail: hermes.detail }, 409)
        }

        const run = registry.create(mode, briefs)
        const execute = mode === 'live' ? runLive(run, config) : runMock(run)
        execute.catch((err) => {
          if (!run.done) {
            run.emit({ type: 'error', briefId: null, message: String(err) })
            run.emit({
              type: 'run.completed',
              briefId: null,
              status: 'failed',
              summary: 'The adapter crashed; see the error above.',
            })
          }
        })
        return json({ runId: run.id, mode })
      },
    },

    '/api/runs/:id/events': {
      GET: (req) => {
        const run = registry.get(req.params.id)
        if (!run) return json({ error: 'Unknown run' }, 404)

        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            const encoder = new TextEncoder()
            const send = (event: unknown) => {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
            }
            for (const event of run.events) send(event)

            if (run.done) {
              controller.close()
              return
            }
            const unsubscribe = run.subscribe((event) => {
              try {
                send(event)
                if (run.done) {
                  unsubscribe()
                  clearInterval(keepalive)
                  controller.close()
                }
              } catch {
                unsubscribe()
                clearInterval(keepalive)
              }
            })
            const keepalive = setInterval(() => {
              try {
                controller.enqueue(encoder.encode(': keepalive\n\n'))
              } catch {
                clearInterval(keepalive)
              }
            }, 10_000)
          },
        })

        return new Response(stream, {
          headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
          },
        })
      },
    },

    '/api/runs/:id/approvals/:approvalId': {
      POST: async (req) => {
        const run = registry.get(req.params.id)
        if (!run) return json({ error: 'Unknown run' }, 404)
        const parsed = DecisionSchema.safeParse(await req.json().catch(() => null))
        if (!parsed.success) return json({ error: 'decision must be "allow" or "deny"' }, 400)
        const accepted = run.decide(req.params.approvalId, parsed.data.decision)
        if (!accepted) return json({ error: 'Approval not pending (already decided?)' }, 409)
        return json({ ok: true })
      },
    },
  },
  fetch() {
    return json({ error: 'Not found' }, 404)
  },
})

console.log(`[desk] bridge server listening on http://127.0.0.1:${server.port}`)
