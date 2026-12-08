import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { Brief } from '@/shared/events'

interface Props {
  briefs: Brief[]
  disabled: boolean
  onChange: (briefs: Brief[]) => void
}

export function BriefEditor({ briefs, disabled, onChange }: Props) {
  const update = (id: string, patch: Partial<Brief>) => {
    onChange(briefs.map((b) => (b.id === id ? { ...b, ...patch } : b)))
  }
  const remove = (id: string) => onChange(briefs.filter((b) => b.id !== id))

  if (briefs.length === 0) return null

  return (
    <div className="space-y-3">
      {briefs.map((brief, index) => (
        <Card key={brief.id} className="py-3">
          <CardContent className="space-y-2 px-4">
            <div className="flex items-center gap-2">
              <Badge variant="secondary" className="shrink-0 font-mono">
                {index + 1}
              </Badge>
              <Input
                value={brief.title}
                disabled={disabled}
                onChange={(e) => update(brief.id, { title: e.target.value })}
                className="h-8 text-sm font-medium"
                aria-label={`Brief ${index + 1} title`}
              />
              <Button
                variant="ghost"
                size="sm"
                disabled={disabled || briefs.length === 1}
                onClick={() => remove(brief.id)}
                className="text-muted-foreground shrink-0"
              >
                Remove
              </Button>
            </div>
            <Textarea
              value={brief.prompt}
              disabled={disabled}
              onChange={(e) => update(brief.id, { prompt: e.target.value })}
              className="min-h-16 text-sm"
              aria-label={`Brief ${index + 1} prompt`}
            />
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
