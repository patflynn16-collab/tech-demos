# Bookmark Reel

Turn a handful of X post URLs or short notes into a 15–20 second animated
"weekly highlights" video. The reel is a [Remotion](https://www.remotion.dev)
composition written in React: you edit the items on the left, watch the video
update live in the embedded `@remotion/player`, and click **Render MP4** to
produce a real video file — no API keys, no network calls to X.

## Run it

```bash
bun install
bun run dev
```

Then open http://localhost:5173. The `dev` script starts two processes:

- **Vite** on port 5173 — the editor UI with the live preview.
- **A Bun render server** on port 3001 — Vite proxies `/api/*` to it.

The editor preloads a sample reel from `src/data/sample-reel.json`, so it
plays something immediately.

## Rendering an MP4

Click **Render MP4**. The Bun server bundles the Remotion composition with
`@remotion/bundler`, renders it with `@remotion/renderer`, writes the file to
`out/reel-<id>.mp4`, and the UI shows a progress bar and then a download
button.

> **Note:** on the first render, Remotion downloads Chrome Headless Shell
> (~100 MB) into `node_modules/.remotion`. That one-time download can take a
> minute; later renders skip it.

## How it works

- `src/remotion/schema.ts` — the zod schema for the reel props
  (`{ title, theme, items[] }`) and the duration math: 90 frames of title
  card, 90 per item, 90 of outro at 30 fps, so 3 items ≈ 15s and 5 items ≈ 21s.
- `src/remotion/HighlightsReel.tsx` — the composition: an animated title
  card, one spring/slide-in card per item, and an outro with the item count.
- `src/remotion/Root.tsx` — registers the `HighlightsReel` composition and
  computes `durationInFrames` from the item count via `calculateMetadata`.
- `src/App.tsx` — the editor (shadcn/ui) with the `@remotion/player` preview.
- `server/render.ts` — `Bun.serve` routes: `POST /api/render` starts a job,
  `GET /api/render/:id` reports progress, `GET /api/render/:id/download`
  serves the MP4.

## Tests

```bash
bun test
```

Covers the props schema (sample JSON parses, bad input rejected, defaults
filled in) and the duration calculation.

## Limitations (by design, see PLAN.md)

- Post content is not fetched from X — URLs are rendered as text.
- No audio, no cloud rendering, no project saving, one template.
