import { SAMPLE_BRIEFINGS } from "@/lib/samples"
import { cn } from "@/lib/utils"

export function SampleChips({
  activeId,
  disabled,
  onPick,
}: {
  activeId: string | null
  disabled?: boolean
  onPick: (id: string) => void
}) {
  return (
    <div>
      <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        Example briefings <span className="normal-case">(sample text)</span>
      </p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Example briefings">
        {SAMPLE_BRIEFINGS.map((sample) => {
          const active = sample.id === activeId
          return (
            <button
              key={sample.id}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() => onPick(sample.id)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-sm transition-colors outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-foreground hover:border-primary/60 hover:text-foreground",
              )}
            >
              {sample.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
