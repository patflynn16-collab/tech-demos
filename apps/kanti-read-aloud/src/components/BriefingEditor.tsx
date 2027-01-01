import { Textarea } from "@/components/ui/textarea"
import { SOFT_CHAR_CAP } from "@/lib/samples"
import { splitSentences } from "@/lib/sentences"
import { cn } from "@/lib/utils"

/** Rough speaking pace used for the listen-length estimate under the box. */
const CHARS_PER_SECOND = 15.5

export function estimateListenSeconds(text: string): number {
  return text.trim().length / CHARS_PER_SECOND
}

/**
 * VEED-style script box. While idle it is an editable textarea with a
 * character count and a soft-cap warning; while speaking it swaps to a
 * read-only view that highlights the sentence currently being spoken.
 */
export function BriefingEditor({
  text,
  playing,
  currentIndex,
  onChange,
}: {
  text: string
  playing: boolean
  currentIndex: number | null
  onChange: (value: string) => void
}) {
  const count = text.length
  const overCap = count > SOFT_CHAR_CAP
  const estimate = estimateListenSeconds(text)

  return (
    <div>
      {playing ? (
        <div
          aria-label="Briefing being read aloud"
          className="min-h-44 w-full rounded-lg border border-primary/40 bg-card px-3.5 py-3 text-base leading-relaxed shadow-xs"
        >
          {splitSentences(text).map((chunk, i) => (
            <span
              key={`${chunk.start}-${chunk.end}`}
              data-sentence={i}
              data-speaking={i === currentIndex || undefined}
              className={cn(
                "rounded-sm box-decoration-clone px-0.5 transition-colors duration-200",
                i === currentIndex
                  ? "bg-primary/25 text-foreground shadow-[inset_0_-2px_0_0_var(--primary)]"
                  : "text-muted-foreground",
              )}
            >
              {chunk.text}{" "}
            </span>
          ))}
        </div>
      ) : (
        <Textarea
          aria-label="Briefing text"
          placeholder="Paste or type a short briefing to read aloud…"
          value={text}
          rows={6}
          className="min-h-44 resize-y bg-card"
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>
          {count > 0 ? <>≈ {Math.max(1, Math.round(estimate))} s listen</> : "Nothing to read yet"}
        </span>
        <span className={cn("font-mono tabular-nums", overCap && "font-medium text-status-amber")}>
          {count} / {SOFT_CHAR_CAP}
        </span>
      </div>
      {overCap && (
        <p role="status" className="mt-1 text-xs text-status-amber">
          Long briefing — synthesis still works, but snappy playback is happiest under{" "}
          {SOFT_CHAR_CAP} characters.
        </p>
      )}
    </div>
  )
}
