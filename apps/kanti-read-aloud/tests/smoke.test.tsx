import { afterEach, describe, expect, test } from "bun:test"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import App from "../src/App"
import type { AudioSink, PlaybackHandle } from "../src/lib/audio"
import type { TtsEngine } from "../src/lib/engine"
import { SAMPLE_BRIEFINGS } from "../src/lib/samples"

afterEach(cleanup)

/** Fake engine: ~50 samples of audio per character, after a short async hop. */
function createFakeEngine(): TtsEngine & { calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    sampleRate: 24000,
    payloadBytes: 334_000,
    async synthesize(text: string) {
      calls.push(text)
      await new Promise((resolve) => setTimeout(resolve, 2))
      return new Int16Array(text.length * 50).fill(1200)
    },
  }
}

/** Fake sink: "plays" each chunk for a few ms of wall time. */
function createFakeSink(): AudioSink & { played: number[] } {
  const played: number[] = []
  return {
    played,
    async unlock() {},
    play(pcm): PlaybackHandle {
      played.push(pcm.length)
      let settled = false
      let resolveDone!: () => void
      const done = new Promise<void>((resolve) => {
        resolveDone = () => {
          if (!settled) {
            settled = true
            resolve()
          }
        }
      })
      const timer = setTimeout(resolveDone, 8)
      return {
        done,
        progress: () => (settled ? 1 : 0.5),
        setRate: () => {},
        stop: () => {
          clearTimeout(timer)
          resolveDone()
        },
      }
    },
  }
}

describe("Fleet Read-Aloud smoke test", () => {
  test("renders sample chips, the text area and the Play button", async () => {
    render(<App engine={createFakeEngine()} sink={createFakeSink()} />)

    for (const sample of SAMPLE_BRIEFINGS) {
      expect(screen.getByRole("button", { name: sample.label })).toBeTruthy()
    }
    expect(screen.getByLabelText("Briefing text")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy()

    // Warm-up finishes → Play becomes enabled.
    await waitFor(() => {
      const play = screen.getByRole("button", { name: "Play" }) as HTMLButtonElement
      expect(play.disabled).toBe(false)
    })
  })

  test("mocked engine path: picks a sample, plays, highlights and updates stats", async () => {
    const engine = createFakeEngine()
    const sink = createFakeSink()
    render(<App engine={engine} sink={sink} />)

    await waitFor(() => {
      expect((screen.getByRole("button", { name: "Play" }) as HTMLButtonElement).disabled).toBe(
        false,
      )
    })

    // Engine load time + download size appear after warm-up.
    expect(engine.calls.length).toBe(1)
    const statsEl = screen.getByLabelText("Engine stats")
    expect(statsEl.textContent).toContain("ms")
    expect(statsEl.textContent).toContain("326 KB")

    // Pick the trail-conditions sample.
    fireEvent.click(screen.getByRole("button", { name: "Trail conditions" }))
    const textarea = screen.getByLabelText("Briefing text") as HTMLTextAreaElement
    expect(textarea.value).toBe(SAMPLE_BRIEFINGS[2].text)

    // Play: sentences are queued to the engine and the current one is highlighted.
    fireEvent.click(screen.getByRole("button", { name: "Play" }))

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy()
      expect(document.querySelector("[data-speaking]")).toBeTruthy()
    })

    // Per-sentence synthesis: more than one chunk for multi-sentence text.
    await waitFor(() => {
      expect(engine.calls.length).toBeGreaterThan(2)
    })

    // Run completes: Play returns, stats fill in, WAV download unlocks.
    await waitFor(
      () => {
        expect(screen.getByRole("button", { name: "Play" })).toBeTruthy()
      },
      { timeout: 3000 },
    )

    expect(sink.played.length).toBeGreaterThan(1)

    const stats = screen.getByLabelText("Engine stats").textContent ?? ""
    expect(stats).not.toContain("—") // every stat has a value now
    expect(stats).toContain("× RT")

    const wavButton = screen.getByRole("button", {
      name: "Download WAV of the last synthesis",
    }) as HTMLButtonElement
    expect(wavButton.disabled).toBe(false)

    // Progress bar reached the end.
    const bar = screen.getByRole("progressbar", { name: "Playback progress" })
    expect(bar.getAttribute("aria-valuenow")).toBe("100")
  })

  test("Stop interrupts playback and returns to the editor", async () => {
    const engine = createFakeEngine()
    const sink = createFakeSink()
    render(<App engine={engine} sink={sink} />)

    await waitFor(() => {
      expect((screen.getByRole("button", { name: "Play" }) as HTMLButtonElement).disabled).toBe(
        false,
      )
    })

    fireEvent.click(screen.getByRole("button", { name: "Play" }))
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy()
    })

    fireEvent.click(screen.getByRole("button", { name: "Stop" }))
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Play" })).toBeTruthy()
      expect(screen.getByLabelText("Briefing text")).toBeTruthy()
    })
  })

  test("shows the error state when the engine cannot start", async () => {
    const engine: TtsEngine = {
      sampleRate: 24000,
      payloadBytes: 0,
      synthesize: () => Promise.reject(new Error("WebAssembly is unavailable.")),
    }
    render(<App engine={engine} sink={createFakeSink()} />)

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("Voice engine unavailable")
    })
    expect(screen.queryByRole("button", { name: "Play" })).toBeNull()
  })
})
