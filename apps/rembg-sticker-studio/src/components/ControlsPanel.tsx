import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Slider } from '@/components/ui/slider'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Toggle } from '@/components/ui/toggle'
import type { StickerOptions } from '@/lib/render'

interface ControlsPanelProps {
  options: StickerOptions
  onChange: (options: StickerOptions) => void
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex items-center gap-2">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="size-8 cursor-pointer rounded-md border bg-transparent p-0.5"
          aria-label={label}
        />
        <code className="w-16 text-xs text-muted-foreground">{value}</code>
      </span>
    </label>
  )
}

function SliderField({
  label,
  value,
  min,
  max,
  step = 1,
  format,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  format?: (v: number) => string
  onChange: (v: number) => void
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="text-xs tabular-nums">{format ? format(value) : value}</span>
      </div>
      <Slider
        value={value}
        min={min}
        max={max}
        step={step}
        onValueChange={(v) => onChange(Array.isArray(v) ? v[0] : v)}
        aria-label={label}
      />
    </div>
  )
}

export function ControlsPanel({ options, onChange }: ControlsPanelProps) {
  const { background, outline, shadow } = options
  const setBackground = (patch: Partial<StickerOptions['background']>) =>
    onChange({ ...options, background: { ...background, ...patch } })
  const setOutline = (patch: Partial<StickerOptions['outline']>) =>
    onChange({ ...options, outline: { ...outline, ...patch } })
  const setShadow = (patch: Partial<StickerOptions['shadow']>) =>
    onChange({ ...options, shadow: { ...shadow, ...patch } })

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Sticker style</CardTitle>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="background">
          <TabsList className="w-full">
            <TabsTrigger value="background" className="flex-1">
              Background
            </TabsTrigger>
            <TabsTrigger value="outline" className="flex-1">
              Outline &amp; shadow
            </TabsTrigger>
          </TabsList>

          <TabsContent value="background" className="space-y-4 pt-2">
            <ToggleGroup
              value={[background.type]}
              onValueChange={(v) => {
                const next = v[0] as typeof background.type | undefined
                if (next) setBackground({ type: next })
              }}
              variant="outline"
              className="w-full"
            >
              <ToggleGroupItem value="transparent" className="flex-1 text-xs">
                Transparent
              </ToggleGroupItem>
              <ToggleGroupItem value="solid" className="flex-1 text-xs">
                Solid
              </ToggleGroupItem>
              <ToggleGroupItem value="gradient" className="flex-1 text-xs">
                Gradient
              </ToggleGroupItem>
            </ToggleGroup>

            {background.type === 'transparent' && (
              <p className="text-xs text-muted-foreground">
                The PNG keeps full transparency — the checkerboard is just a preview.
              </p>
            )}
            {background.type === 'solid' && (
              <ColorField label="Color" value={background.color} onChange={(v) => setBackground({ color: v })} />
            )}
            {background.type === 'gradient' && (
              <div className="space-y-4">
                <ColorField label="From" value={background.gradientFrom} onChange={(v) => setBackground({ gradientFrom: v })} />
                <ColorField label="To" value={background.gradientTo} onChange={(v) => setBackground({ gradientTo: v })} />
                <SliderField
                  label="Angle"
                  value={background.gradientAngle}
                  min={0}
                  max={360}
                  format={(v) => `${v}°`}
                  onChange={(v) => setBackground({ gradientAngle: v })}
                />
              </div>
            )}
          </TabsContent>

          <TabsContent value="outline" className="space-y-4 pt-2">
            <SliderField
              label="Outline width"
              value={outline.width}
              min={0}
              max={48}
              format={(v) => `${v}px`}
              onChange={(v) => setOutline({ width: v })}
            />
            <ColorField label="Outline color" value={outline.color} onChange={(v) => setOutline({ color: v })} />

            <div className="flex items-center justify-between gap-3 pt-1 text-sm">
              <span className="text-muted-foreground">Drop shadow</span>
              <Toggle
                pressed={shadow.enabled}
                onPressedChange={(pressed) => setShadow({ enabled: pressed })}
                variant="outline"
                size="sm"
                aria-label="Toggle drop shadow"
              >
                {shadow.enabled ? 'On' : 'Off'}
              </Toggle>
            </div>
            {shadow.enabled && (
              <div className="space-y-4">
                <SliderField label="Blur" value={shadow.blur} min={0} max={60} format={(v) => `${v}px`} onChange={(v) => setShadow({ blur: v })} />
                <SliderField
                  label="Offset"
                  value={shadow.offsetY}
                  min={-40}
                  max={40}
                  format={(v) => `${v}px`}
                  onChange={(v) => setShadow({ offsetY: v })}
                />
                <SliderField
                  label="Opacity"
                  value={shadow.opacity}
                  min={0}
                  max={1}
                  step={0.05}
                  format={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => setShadow({ opacity: v })}
                />
              </div>
            )}
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  )
}
