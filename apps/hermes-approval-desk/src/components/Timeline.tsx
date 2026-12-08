import { useEffect, useRef } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import type { DeskEvent } from '@/shared/events'

interface Props {
  events: DeskEvent[]
  pending: Set<string>
  running: boolean
  onDecide: (approvalId: string, decision: 'allow' | 'deny') => void
}

function formatArgs(args: Record<string, unknown>): string {
  const entries = Object.entries(args)
  if (entries.length === 0) return ''
  return entries
    .map(([key, value]) => {
      const text = typeof value === 'string' ? value : JSON.stringify(value)
      return `${key}: ${text.length > 120 ? `${text.slice(0, 120)}…` : text}`
    })
    .join('\n')
}

function decisionFor(events: DeskEvent[], approvalId: string): 'allow' | 'deny' | null {
  for (const event of events) {
    if (event.type === 'approval.decision' && event.approvalId === approvalId) {
      return event.decision
    }
  }
  return null
}

export function Timeline({ events, pending, running, onDecide }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [events.length])

  if (events.length === 0) {
    return (
      <div className="text-muted-foreground flex h-full min-h-48 items-center justify-center text-sm">
        {running ? 'Waiting for the first event…' : 'Split a request and start a run to see the live timeline.'}
      </div>
    )
  }

  return (
    <div className="space-y-2">
      {events.map((event) => (
        <EventRow key={event.id} event={event} events={events} pending={pending} onDecide={onDecide} />
      ))}
      {running && (
        <div className="text-muted-foreground animate-pulse px-1 py-2 text-xs">Agent working…</div>
      )}
      <div ref={bottomRef} />
    </div>
  )
}

function EventRow({
  event,
  events,
  pending,
  onDecide,
}: {
  event: DeskEvent
  events: DeskEvent[]
  pending: Set<string>
  onDecide: Props['onDecide']
}) {
  switch (event.type) {
    case 'run.started':
      return (
        <p className="text-muted-foreground px-1 text-xs">
          Run started in <span className="font-medium">{event.mode}</span> mode ·{' '}
          {event.briefs.length} brief{event.briefs.length === 1 ? '' : 's'}
        </p>
      )

    case 'brief.started':
      return (
        <div className="flex items-center gap-3 pt-4 first:pt-0">
          <Separator className="flex-1" />
          <span className="text-foreground shrink-0 text-sm font-semibold">{event.title}</span>
          <Separator className="flex-1" />
        </div>
      )

    case 'step':
      return <p className="text-muted-foreground px-1 text-sm leading-relaxed">{event.text}</p>

    case 'tool.call':
      return (
        <div className="bg-muted/50 rounded-md border px-3 py-2">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              {event.tool}
            </Badge>
            {event.requiresApproval && (
              <span className="text-muted-foreground text-xs">needs approval</span>
            )}
          </div>
          {Object.keys(event.args).length > 0 && (
            <pre className="text-muted-foreground mt-1.5 overflow-x-auto font-mono text-xs whitespace-pre-wrap">
              {formatArgs(event.args)}
            </pre>
          )}
        </div>
      )

    case 'approval.request': {
      const isPending = pending.has(event.approvalId)
      const decision = decisionFor(events, event.approvalId)
      return (
        <Card
          className={
            isPending
              ? 'border-amber-400 bg-amber-50 py-3 shadow-sm dark:border-amber-600 dark:bg-amber-950/30'
              : 'border-dashed py-3 opacity-80'
          }
        >
          <CardHeader className="px-4 pb-0">
            <CardTitle className="flex items-center gap-2 text-sm">
              <span aria-hidden>⚠️</span> Approval required
              <Badge variant="outline" className="font-mono text-xs">
                {event.tool}
              </Badge>
              {decision && (
                <Badge
                  variant={decision === 'allow' ? 'secondary' : 'destructive'}
                  className="ml-auto uppercase"
                >
                  {decision === 'allow' ? 'Allowed' : 'Denied'}
                </Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 px-4">
            <p className="text-sm">{event.reason}</p>
            {Object.keys(event.args).length > 0 && (
              <pre className="bg-background/60 overflow-x-auto rounded border px-2 py-1.5 font-mono text-xs whitespace-pre-wrap">
                {formatArgs(event.args)}
              </pre>
            )}
            {isPending && (
              <div className="flex gap-2 pt-1">
                <Button size="sm" onClick={() => onDecide(event.approvalId, 'allow')}>
                  Allow
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => onDecide(event.approvalId, 'deny')}
                >
                  Deny
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )
    }

    case 'approval.decision':
      return null // rendered as a badge on the request card

    case 'tool.result':
      return (
        <div
          className={`rounded-md border px-3 py-2 text-xs ${
            event.blocked
              ? 'border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/30'
              : event.ok
                ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-900 dark:bg-emerald-950/20'
                : 'border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/30'
          }`}
        >
          <div className="mb-1 flex items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              {event.tool}
            </Badge>
            <span
              className={
                event.blocked
                  ? 'font-medium text-red-700 dark:text-red-400'
                  : event.ok
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-700 dark:text-red-400'
              }
            >
              {event.blocked ? 'blocked' : event.ok ? 'ok' : 'failed'}
            </span>
          </div>
          <pre className="text-muted-foreground overflow-x-auto font-mono whitespace-pre-wrap">
            {event.preview}
          </pre>
        </div>
      )

    case 'brief.completed':
      return (
        <p className="px-1 text-sm">
          <span className="text-emerald-700 dark:text-emerald-400">✓</span>{' '}
          <span className="text-muted-foreground">{event.summary}</span>
        </p>
      )

    case 'run.completed':
      return (
        <Card className="bg-muted/60 py-3">
          <CardContent className="px-4 text-sm">
            <span className="font-medium capitalize">{event.status}.</span>{' '}
            <span className="text-muted-foreground">{event.summary}</span>
          </CardContent>
        </Card>
      )

    case 'error':
      return (
        <p className="text-destructive px-1 text-sm">
          <span className="font-medium">Error:</span> {event.message}
        </p>
      )
  }
}
