import { useCallback, useMemo, useState } from "react"
import { Download, Loader2, Play, Square, TriangleAlert } from "lucide-react"
import { BriefingEditor } from "@/components/BriefingEditor"
import { Header } from "@/components/Header"
import { SampleChips } from "@/components/SampleChips"
import { SpeedControl } from "@/components/SpeedControl"
import { StatsRow } from "@/components/StatsRow"
import { Button } from "@/components/ui/button"
import { useReadAloud } from "@/hooks/useReadAloud"
import { useTheme } from "@/hooks/useTheme"
import { createWebAudioSink, type AudioSink } from "@/lib/audio"
import { createKantiEngine, type TtsEngine } from "@/lib/engine"
import { SAMPLE_BRIEFINGS } from "@/lib/samples"
import { encodeWav } from "@/lib/wav"

export interface AppProps {
  /** Injectable for tests; defaults to the real kanti-tts engine. */
  engine?: TtsEngine
  /** Injectable for tests; defaults to Web Audio. */
  sink?: AudioSink
}

export default function App({ engine: engineProp, sink: sinkProp }: AppProps) {
  const [engine] = useState<TtsEngine>(() => engineProp ?? createKantiEngine())
  const [sink] = useState<AudioSink>(() => sinkProp ?? createWebAudioSink())
  const { theme, toggle } = useTheme()

  const [text, setText] = useState(SAMPLE_BRIEFINGS[0].text)
  const reader = useReadAloud(engine, sink)

  const activeSampleId = useMemo(
    () => SAMPLE_BRIEFINGS.find((s) => s.text === text)?.id ?? null,
    [text],
  )

  const pickSample = useCallback(
    (id: string) => {
      const sample = SAMPLE_BRIEFINGS.find((s) => s.id === id)
      if (sample) setText(sample.text)
    },
    [],
  )

  const downloadWav = useCallback(() => {
    if (!reader.lastRun) return
    const bytes = encodeWav(reader.lastRun.pcm, reader.lastRun.sampleRate)
    const buffer = new ArrayBuffer(bytes.length)
    new Uint8Array(buffer).set(bytes)
    const blob = new Blob([buffer], { type: "audio/wav" })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = "fleet-briefing.wav"
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }, [reader.lastRun])

  const engineLoading = reader.engineStatus === "loading"
  const engineBroken = reader.engineStatus === "error"

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-5 px-4 py-6 sm:gap-6 sm:py-10">
      <Header theme={theme} onToggleTheme={toggle} />

      <SampleChips activeId={activeSampleId} disabled={reader.playing} onPick={pickSample} />

      {/* Player card with Imprint-style thin progress bar across the top. */}
      <section
        aria-label="Read-aloud player"
        className="overflow-hidden rounded-xl border bg-card/40 shadow-sm"
      >
        <div
          role="progressbar"
          aria-label="Playback progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(reader.progress * 100)}
          className="h-1 w-full bg-muted"
        >
          <div
            data-testid="progress-fill"
            className="h-full bg-primary transition-[width] duration-150 ease-linear"
            style={{ width: `${reader.progress * 100}%` }}
          />
        </div>

        <div className="flex flex-col gap-4 p-4 sm:p-5">
          <BriefingEditor
            text={text}
            playing={reader.playing}
            currentIndex={reader.currentIndex}
            onChange={setText}
          />

          <StatsRow stats={reader.stats} />

          {engineBroken ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-status-red/50 bg-status-red/10 px-3.5 py-3 text-sm"
            >
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-status-red" />
              <div>
                <p className="font-medium text-status-red">Voice engine unavailable</p>
                <p className="mt-0.5 text-muted-foreground">
                  {reader.engineError ?? "Unknown error."} This demo needs WebAssembly, module
                  workers and DecompressionStream — a current Chrome, Edge, Firefox or Safari.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              {reader.playing ? (
                <Button
                  size="xl"
                  className="grow basis-48 sm:grow-0"
                  onClick={reader.stop}
                  aria-label="Stop"
                >
                  <Square className="fill-current" /> Stop
                </Button>
              ) : (
                <Button
                  size="xl"
                  className="grow basis-48 sm:grow-0"
                  disabled={engineLoading || text.trim().length === 0}
                  onClick={() => reader.play(text)}
                  aria-label="Play"
                >
                  {engineLoading ? (
                    <>
                      <Loader2 className="animate-spin" /> Loading voice…
                    </>
                  ) : (
                    <>
                      <Play className="fill-current" /> Play
                    </>
                  )}
                </Button>
              )}

              <SpeedControl speed={reader.speed} onChange={reader.setSpeed} />

              <Button
                variant="outline"
                size="lg"
                disabled={!reader.lastRun}
                onClick={downloadWav}
                aria-label="Download WAV of the last synthesis"
              >
                <Download /> WAV
              </Button>
            </div>
          )}

          {engineLoading && (
            <p role="status" className="text-xs text-muted-foreground">
              Initializing the WebAssembly voice engine in a worker — first synthesis warms it up.
            </p>
          )}
          {reader.playbackError && !engineBroken && (
            <p role="alert" className="text-sm text-status-red">
              {reader.playbackError}
            </p>
          )}
        </div>
      </section>

      <footer className="text-xs leading-relaxed text-muted-foreground">
        Speech is synthesized on this device by{" "}
        <a
          className="underline decoration-primary/60 underline-offset-2 hover:text-foreground"
          href="https://github.com/kantiai/kanti-tts"
          target="_blank"
          rel="noreferrer"
        >
          Kanti Tiny
        </a>{" "}
        (Apache-2.0) — a C engine compiled to WebAssembly. No API keys, no server: text never
        leaves the device. Speed changes use playback rate, so pitch shifts with speed.
      </footer>
    </div>
  )
}
