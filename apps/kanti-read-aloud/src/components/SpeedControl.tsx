import { Gauge, Minus, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Slider } from "@/components/ui/slider"
import {
  SPEED_MAX,
  SPEED_MIN,
  SPEED_PRESETS,
  formatSpeed,
  stepSpeed,
} from "@/lib/speed"
import { cn } from "@/lib/utils"

/**
 * Headway-style playback speed sheet: big centered value, −/+ stepper,
 * slider and preset chips. Renders as a popover on desktop and a bottom
 * sheet on small screens.
 */
export function SpeedControl({
  speed,
  onChange,
}: {
  speed: number
  onChange: (value: number) => void
}) {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="outline" size="lg" aria-label={`Playback speed ${formatSpeed(speed)}`}>
            <Gauge />
            {formatSpeed(speed)}
          </Button>
        }
      />
      <PopoverContent aria-label="Playback speed">
        <p className="text-center text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Playback speed
        </p>
        <div className="mt-3 flex items-center justify-center gap-5">
          <Button
            variant="outline"
            size="icon"
            aria-label="Slower"
            disabled={speed <= SPEED_MIN}
            onClick={() => onChange(stepSpeed(speed, -1))}
          >
            <Minus />
          </Button>
          <span className="min-w-24 text-center font-mono text-4xl font-semibold tabular-nums">
            {formatSpeed(speed)}
          </span>
          <Button
            variant="outline"
            size="icon"
            aria-label="Faster"
            disabled={speed >= SPEED_MAX}
            onClick={() => onChange(stepSpeed(speed, 1))}
          >
            <Plus />
          </Button>
        </div>
        <div className="mt-4">
          <Slider
            min={SPEED_MIN}
            max={SPEED_MAX}
            step={0.05}
            value={speed}
            onValueChange={(value) => onChange(Array.isArray(value) ? value[0] : value)}
          />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>0.5x</span>
            <span>2x</span>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-4 gap-2">
          {SPEED_PRESETS.map((preset) => {
            const active = Math.abs(preset.value - speed) < 0.001
            return (
              <button
                key={preset.label}
                type="button"
                aria-pressed={active}
                onClick={() => onChange(preset.value)}
                className={cn(
                  "rounded-full border px-2 py-1.5 text-sm transition-colors outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border hover:border-primary/60",
                )}
              >
                {preset.label}
              </button>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}
