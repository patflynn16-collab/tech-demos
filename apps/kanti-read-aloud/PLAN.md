# Fleet Read-Aloud — Plan

## Goal

An offline, in-browser read-aloud desk for short bot briefings: paste or pick a briefing, press Play, and a 254 KB neural voice (Kanti Tiny, WebAssembly) speaks it locally — no API keys, no server, text never leaves the device.

## Single-user MVP + explicit outs

**In:** one screen; 3 built-in sample briefings; editable text area (~600 char soft cap); per-sentence synthesis with live sentence highlight and a thin top progress bar; Play/Stop; playback speed 0.5x–2x (stepper + slider + presets in a popover/bottom sheet); stats readout (engine load time, time to first audio, audio length, real-time factor, engine download size); Download WAV of the last synthesis; dark (default) / light theme; loading state while the engine warms up and a clear error state when WASM/Web Audio is unavailable; mobile-first (360×800) through desktop (1280×800).

**Out (deferred):** multiple voices or languages (the package ships one English voice); word-level highlighting (engine emits no timestamps — sentence granularity is honest); pitch-preserving time-stretch (AudioBufferSourceNode.playbackRate is the pragmatic demo choice); saving/sharing briefings; PWA/offline-manifest packaging; server rendering.

## Library choice (pinned)

`kanti-tts@1.0.0` — exact pin, published 2026-12-29T13:30:00Z (≥72 h old at build time, satisfies `minimumReleaseAge = 259200`). Newer 1.0.1/1.0.2/1.0.4 are under 72 h and are not used. The `0.0.0-stage` placeholder is not the engine; 1.0.0 is the real package (16 files, ~355 KB unpacked, Apache-2.0, ships LICENSE/NOTICE/CMUDICT-LICENSE).

Verified API (from the package README + `index.d.ts`, not guessed):

- `say(text, seed?) → Promise<Int16Array>` — 16-bit mono PCM at `sampleRate` (24000 Hz).
- `stream(text, onSamples, seed?)` — chunked synthesis callbacks.
- `wav(pcm) → Uint8Array` — WAV bytes.
- `KantiError` with codes `TEXT | SEED | WORKER | SYNTHESIS | GESTURE | AUDIO`.
- The engine + voice are embedded in the JS bundle as a compressed base64 string and run in a blob module worker — **no separate `.wasm` asset**, so the `/kanti-read-aloud/` Pages base path needs no special asset handling. Requires module workers, WebAssembly and `DecompressionStream`.
- We do our own Web Audio playback (for speed control, progress and highlight), so we use `say()` per sentence, not the library's `speak()`. AudioContext is created/resumed inside the user's Play gesture (iOS Safari).

## Task list (vertical slices)

1. **Plan + scaffold** — this PLAN.md; `bunx create-vite` (react-ts); `bunfig.toml` with `[install] minimumReleaseAge = 259200` written before any install; pin `kanti-tts@1.0.0` exact.
2. **Core logic (pure, tested)** — `splitSentences` (sentence chunking), `clampSpeed` + presets, stats math (real-time factor), `encodeWav` (RIFF header, our own encoder for the download button).
3. **Engine + playback slice** — engine adapter over `say()` (injectable for tests), warm-up on first load (measures engine load time), per-sentence pipeline: synthesize sentence n+1 while n plays; highlight + weighted progress; Stop cancels cleanly.
4. **UI slice** — header (title, tagline, theme toggle), sample chips, textarea with char count + soft-cap warning, big Play/Stop, speed popover (big value, −/+ stepper, slider, preset chips), stats row, Download WAV, loading/error states. shadcn/ui `base-nova`, minimalist; navy/gold fleet palette.
5. **Tests** — `bun test`: unit tests for chunking, speed, stats, WAV header; smoke test (happy-dom) rendering the app with a mocked engine that "plays" and updates stats.
6. **Ship** — verify `bun install && bun run dev`, static `bun run build` under `--base=/kanti-read-aloud/`, screenshots + video, one PR.

## Stack (one-line rationale each)

- **Bun** — repo-standard runtime, package manager and test runner.
- **Vite + React 19 + TypeScript** — official `create-vite` scaffold; matches every other app in this repo and the Pages build pipeline.
- **Tailwind CSS v4 + shadcn/ui (base-nova, minimalist)** — repo-standard UI kit; popover/slider/button primitives absorb the speed-sheet work.
- **kanti-tts 1.0.0 (exact)** — the demo's subject; in-browser neural TTS with zero assets to host.
- **bun test + @testing-library/react + happy-dom** — smallest testing surface that covers logic + a render smoke test.

## Design tokens

Navy `#0B1F3A` / `#13254A` backgrounds, gold `#C9A227` primary (Play, active chip, progress bar), status green `#4FA36B`, blue `#4A7FD0`, amber `#E3A53B`, red `#D9534F`. Dark default, light mode equally deliberate. Borrowed patterns: Headway's speed sheet (big value + stepper + slider + preset chips), Imprint's thin top reading progress bar, VEED's script box with inline play + length estimate.

## Deferred and why

- **Word-level karaoke highlight** — engine provides no per-word timing; faking it would misrepresent the library.
- **Pitch-preserving rate change** — needs a phase vocoder / worklet; out of scope for an MVP demo, `playbackRate` is standard for read-aloud demos.
- **PWA install/offline cache** — the Pages pipeline serves static assets already; a manifest adds nothing to the core demo.
- **Long-document reading** — soft cap keeps synthesis latency honest for a "short briefings" desk.
