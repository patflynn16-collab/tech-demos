# rembg Sticker Studio

A single-user, browser-only sticker maker. Drop in a photo (or pick a bundled sample), an
ISNet background-removal model — the same class of ONNX model the Python tool
[rembg](https://github.com/danielgatis/rembg) uses — cuts out the subject **entirely in your
browser**, and you style the cutout with an outline, a background (transparent / solid /
gradient) and a drop shadow, then download a full-size PNG.

![rembg Sticker Studio editing a corgi sticker](docs/screenshot.png)

There is also a [screen-recorded demo video](docs/demo.mp4) of the full flow: sample → removal →
compare slider → background/outline/shadow styling → PNG download.

## How it maps to rembg

rembg is a Python CLI/library that runs U²-Net / ISNet ONNX models server-side. This demo shows
the same idea with zero server: [`@imgly/background-removal`](https://github.com/imgly/background-removal-js)
runs an ISNet model via ONNX Runtime WASM, inside a **Web Worker** so the UI stays responsive.
No image ever leaves the device; the only network traffic is the one-time model download.

## Run it

```bash
bun install
bun run dev
```

Open http://localhost:5173. No API keys. The first removal downloads ~40 MB of model + WASM
files (cached by the browser afterwards).

```bash
bun test        # pure compositing math: dilation, gradients, alpha-over, downscale sizing
bun run build   # static build (used by the Cloudflare Pages deploy)
```

## How it works

- **Removal** (`src/worker/removal.worker.ts`): `@imgly/background-removal` (ISNet, ONNX/WASM)
  in a Web Worker, with download/inference progress forwarded to the UI.
- **Compositing** (`src/lib/compose.ts`): pure typed-array pixel math — an exact Euclidean
  distance transform (Felzenszwalb/Huttenlocher) dilates the alpha mask into the sticker
  outline, plus solid/linear-gradient fills and alpha-over compositing. Tested with `bun test`.
- **Canvas glue** (`src/lib/render.ts`): decoding, downscaling to ≤2048px on the long edge,
  shadow blur, and PNG export.
- **UI**: Vite + React + TS with shadcn/ui (Card, Tabs, Slider, ToggleGroup, Progress) — a
  dropzone (drag-drop / picker / paste), three bundled samples, and a before/after compare slider.

## Hosting notes

The hosted build at
[patflynn-tech-demos.pages.dev/rembg-sticker-studio/](https://patflynn-tech-demos.pages.dev/rembg-sticker-studio/)
is fully static. Model weights are streamed from the library's default CDN
(`staticimgly.com`) on first use rather than bundled, since Cloudflare Pages has a 25 MB
per-file limit (and bundling ~40 MB of weights would bloat the repo anyway). Everything else,
including the three sample photos, is served from the app itself, and all asset URLs respect
the `/rembg-sticker-studio/` base path.

## Licenses

- [`@imgly/background-removal`](https://github.com/imgly/background-removal-js) is
  **AGPL-3.0** (free for this kind of open demo; commercial licensing is available from IMG.LY).
- [rembg](https://github.com/danielgatis/rembg) (the inspiration, not a dependency) is MIT.
- The three sample photos are AI-generated for this demo.
