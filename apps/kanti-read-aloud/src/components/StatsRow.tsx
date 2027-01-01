import {
  formatBytes,
  formatMs,
  formatRtf,
  formatSeconds,
  realTimeFactor,
  type SynthStats,
} from "@/lib/stats"

function Stat({
  label,
  value,
  accentClass,
}: {
  label: string
  value: string
  accentClass?: string
}) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[0.65rem] font-medium tracking-wide text-muted-foreground uppercase">
        {label}
      </dt>
      <dd className={`font-mono text-sm tabular-nums ${accentClass ?? ""}`}>{value}</dd>
    </div>
  )
}

/** Small readout under the text box: engine + last-run numbers. */
export function StatsRow({ stats }: { stats: SynthStats }) {
  const rtf =
    stats.synthesisMs != null && stats.audioSeconds != null
      ? realTimeFactor(stats.synthesisMs, stats.audioSeconds)
      : null

  return (
    <dl
      aria-label="Engine stats"
      className="grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-lg border border-border/70 bg-card/60 px-3.5 py-3 sm:grid-cols-5"
    >
      <Stat
        label="Engine load"
        value={stats.engineLoadMs != null ? formatMs(stats.engineLoadMs) : "—"}
        accentClass="text-status-blue"
      />
      <Stat
        label="First audio"
        value={stats.timeToFirstAudioMs != null ? formatMs(stats.timeToFirstAudioMs) : "—"}
        accentClass="text-status-green"
      />
      <Stat
        label="Audio length"
        value={stats.audioSeconds != null ? formatSeconds(stats.audioSeconds) : "—"}
      />
      <Stat
        label="Real-time factor"
        value={rtf != null ? formatRtf(rtf) : "—"}
        accentClass="text-status-amber"
      />
      <Stat
        label="Engine download"
        value={
          stats.engineBytes != null && stats.engineBytes > 0
            ? `${formatBytes(stats.engineBytes)} (wasm + voice)`
            : "—"
        }
      />
    </dl>
  )
}
