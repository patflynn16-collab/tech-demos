# rembg Sticker Studio — PLAN

**Goal:** A single-user, browser-only sticker maker. You drop in a photo, a background-removal model of the kind rembg uses (ISNet / U²-Net, run in the browser with ONNX/WASM) cuts out the subject, and you style it and download a PNG.

**Source:** rembg (https://github.com/danielgatis/rembg), from the "10 free GitHub tools" list Patrick bookmarked twice (https://x.com/maestrooth/status/2129631007884341544, also @iiiichigo_chan). rembg itself is Python. This demo shows the same idea client-side, with no server, so it can be hosted statically.

## Single-user MVP
- Upload by drag-and-drop, file picker or paste. JPG/PNG/WebP, downscaled to a max of about 2048px on the long edge before inference.
- Background removal runs fully in the browser, with progress shown for the model download and inference. No image leaves the device, and the UI says so.
- A before/after compare slider.
- Background: transparent (checkerboard), a solid color, or a gradient (2 stops plus angle).
- Sticker outline: a white (or any color) stroke with a width slider, built by dilating the alpha mask, plus an optional soft drop shadow.
- Download a PNG at full size.
- Three bundled sample photos so the demo works without your own image.
- Runs with `bun install && bun run dev`. No API keys.

**Out of scope:** batch processing, the server-side Python rembg, accounts, saving history, and video.

## Tasks (vertical slices)
1. Scaffold `apps/rembg-sticker-studio/` with `bunx create-vite` (react-ts). Add `bunfig.toml` with `[install] minimumReleaseAge = 259200` before any install, then `bunx shadcn@latest init` with the minimal preset already used in this repo.
2. Removal engine: research and pick ONE browser library. Prefer `@imgly/background-removal` (ISNet, ONNX/WASM; note its AGPL license in the README) or transformers.js with an ISNet/U²-Net-class ONNX model with a permissive license. Wrap it in a Web Worker so the UI stays responsive. The output is an alpha mask plus the cut-out bitmap. Cloudflare Pages has a 25 MB per-file limit, so load model weights from the library's CDN or split files, and document the choice.
3. Compositing in `lib/compose.ts`: background fill, mask dilation for the outline, shadow, and export to PNG via canvas. Pure functions where possible.
4. UI: dropzone, sample picker, compare slider, and a controls panel (shadcn Card, Tabs, Slider, Button, ToggleGroup, input type=color), plus progress and error states.
5. Static hosting: set Vite `base` so it works under `/rembg-sticker-studio/` on patflynn-tech-demos.pages.dev, and make sure `scripts/build-pages.ts` picks it up (don't edit shared scripts unless strictly required; if needed, explain in the PR).
6. README with what it is, how it maps to rembg, how to run it, licenses, and the screenshot and video.
7. Minimal tests: mask dilation and outline math, the gradient/background compositor on a small synthetic image, and the downscale sizing.

## Stack
- **Vite + React + TS**: a one-screen tool.
- **shadcn/ui + Tailwind** with a minimal preset, matching the other apps.
- **A browser ONNX background-removal library in a Web Worker**: client-only, so static hosting works.
- **bun test** for the pure compositing functions.

## Deferred
- Batch mode, a choice of models (u2netp vs isnet), manual mask touch-up brushes, and a sticker sheet export.

## Done when
- `bun install && bun run dev` opens the studio, and a bundled sample gets its background removed, outlined, recolored and downloaded as a PNG.
- Tests pass, and the hosted build works under `/rembg-sticker-studio/`.
- The PR includes at least one screenshot and one video of the running app.
