# Fleet Read-Aloud

An offline, in-browser read-aloud desk for short bot briefings. Pick a sample briefing (or paste your own), press Play, and a 254 KB neural voice speaks it **locally** — no API keys, no server, text never leaves the device.

Built on [Kanti Tiny](https://github.com/kantiai/kanti-tts) (`kanti-tts@1.0.0`, Apache-2.0): a plain-C text-to-speech engine compiled to WebAssembly, shipped **embedded in the JS bundle** as a compressed string and executed in a blob module worker. There is no separate `.wasm` asset, which also makes sub-path static hosting trivial.

## Features

- **Per-sentence pipeline** — text is sentence-chunked (`src/lib/sentences.ts`) and synthesized sentence by sentence, so playback starts after the first sentence renders while the rest queue in the worker.
- **Live reading view** — the sentence being spoken is highlighted; a thin gold progress bar (char-weighted across sentences) fills along the top of the player.
- **Speed control** — 0.5x–2x via popover (bottom sheet on phones): big value, −/+ stepper, slider, presets 0.8x / Normal / 1.2x / 1.5x. Applied live via `AudioBufferSourceNode.playbackRate` (pitch shifts with speed — honest trade-off, no time-stretcher).
- **Stats readout** — engine load time (warm-up synthesis), time to first audio, audio length, real-time factor, embedded engine download size.
- **WAV export** — the last synthesis (all sentences, 24 kHz mono 16-bit) via a from-scratch RIFF encoder (`src/lib/wav.ts`).
- **Dark (default) / light** fleet theme; mobile-first (no horizontal overflow at 360×800).
- Loading state while the WASM engine warms up; clear error state when WebAssembly / module workers / `DecompressionStream` / Web Audio are missing. The `AudioContext` is created and resumed inside the Play gesture (iOS Safari).

## Run

```sh
bun install
bun run dev     # http://localhost:5173
```

## Test

```sh
bun test        # 37 tests: sentence chunking, speed clamp/presets, stats math, WAV header, render smoke test with a mocked engine
```

## Build (static)

```sh
bun run build   # tsc -b && vite build → dist/
```

The repo's Pages pipeline builds it with `--base=/kanti-read-aloud/` and `VITE_DEMO_STATIC=1`. The app is fully static — nothing server-backed to gate.

## Notes

- `kanti-tts` is pinned to exactly `1.0.0` (published 2026-12-29), the newest version ≥ 72 h old at build time, matching this repo's `minimumReleaseAge = 259200` supply-chain rule.
- Sample briefings are invented example text, labeled as such in the UI.
- The engine speaks English only and rejects text it cannot phonemize; errors surface inline.
