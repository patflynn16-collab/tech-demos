import { useEffect, useMemo, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Textarea } from '@/components/ui/textarea'
import { BriefEditor } from '@/components/BriefEditor'
import { Timeline } from '@/components/Timeline'
import { pendingApprovals, useRun } from '@/hooks/useRun'
import { fetchStatus, selectRunMode, type DeskStatus } from '@/lib/api'
import { STATIC_DEMO } from '@/lib/static-demo'
import { splitRequest } from '@/shared/splitter'
import type { Brief } from '@/shared/events'

const SAMPLE_REQUEST =
  'Research what shipped in the latest Hermes Agent release, then draft a short internal summary with the highlights'

/** Fixed status for the hosted static build, which has no bridge server. */
const STATIC_STATUS: DeskStatus = {
  mode: 'mock',
  hermes: {
    reachable: false,
    authenticated: false,
    detail: 'Hosted demo: the mock replay runs entirely in your browser.',
    baseUrl: '',
  },
}

export default function App() {
  const [status, setStatus] = useState<DeskStatus | null>(STATIC_DEMO ? STATIC_STATUS : null)
  const [request, setRequest] = useState(SAMPLE_REQUEST)
  const [briefs, setBriefs] = useState<Brief[]>([])
  const run = useRun()

  useEffect(() => {
    if (STATIC_DEMO) return
    fetchStatus().then(setStatus).catch(() => setStatus(null))
  }, [])

  const pending = useMemo(() => pendingApprovals(run.events), [run.events])
  const hasRun = run.runId !== null
  const canStart = briefs.length > 0 && briefs.every((b) => b.title.trim() && b.prompt.trim())

  const split = () => setBriefs(splitRequest(request))

  return (
    <div className="bg-background min-h-screen">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div>
            <h1 className="text-lg font-semibold tracking-tight">Hermes Approval Desk</h1>
            <p className="text-muted-foreground text-xs">
              Brief a local Hermes Agent, watch every step, and gate anything risky.
            </p>
          </div>
          {status && (
            <div className="flex flex-col items-end gap-1" title={status.hermes.detail}>
              <Badge variant={status.mode === 'live' ? 'default' : 'secondary'}>
                {status.mode === 'live' ? 'Live · Hermes connected' : 'Mock replay'}
              </Badge>
              {STATIC_DEMO && (
                <p className="text-muted-foreground text-xs">
                  Live mode is disabled on this hosted demo — run{' '}
                  <code>bun install && bun run dev</code> locally.
                </p>
              )}
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-6 py-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">1 · Describe the job</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                value={request}
                onChange={(e) => setRequest(e.target.value)}
                placeholder="What should the agent do? Separate tasks with new lines or “then”."
                className="min-h-24"
                disabled={run.running}
              />
              <div className="flex gap-2">
                <Button onClick={split} disabled={run.running || !request.trim()}>
                  Split into briefs
                </Button>
                {hasRun && !run.running && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      run.reset()
                      setBriefs([])
                    }}
                  >
                    New run
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {briefs.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">2 · Edit the briefs</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <BriefEditor briefs={briefs} disabled={run.running} onChange={setBriefs} />
                <Button
                  className="w-full"
                  disabled={!canStart || run.running}
                  onClick={() => run.start(briefs, selectRunMode(status))}
                >
                  {run.running ? 'Running…' : `Start run (${briefs.length} brief${briefs.length === 1 ? '' : 's'})`}
                </Button>
                {run.error && <p className="text-destructive text-sm">{run.error}</p>}
              </CardContent>
            </Card>
          )}
        </section>

        <section>
          <Card className="h-[calc(100vh-10rem)]">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">3 · Live timeline</CardTitle>
              {pending.size > 0 && (
                <Badge className="bg-amber-500 text-white dark:bg-amber-600">
                  {pending.size} awaiting your decision
                </Badge>
              )}
            </CardHeader>
            <CardContent className="h-[calc(100%-4rem)]">
              <ScrollArea className="h-full pr-3">
                <Timeline
                  events={run.events}
                  pending={pending}
                  running={run.running}
                  onDecide={run.decide}
                />
              </ScrollArea>
            </CardContent>
          </Card>
        </section>
      </main>
    </div>
  )
}
