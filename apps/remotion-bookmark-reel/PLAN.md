# Remotion Bookmark Reel — PLAN

**Goal:** Turn a handful of X post URLs or short notes into a 15–20 second animated "weekly highlights" video, built with React using Remotion, with a live preview in the browser and a one-click MP4 render.

**Source:** https://x.com/0xMorlex/status/2129608914220048842 (Remotion is #6 in a list of 12 open-source repos). About 2.2k posts on X mentioned it in the 7 days before Dec 7, 2026.

## Single-user MVP
- An editor screen with a textarea or list of items. Each item is a title or URL, a short note, and an optional handle. A sample JSON file preloads it.
- A theme picker that sets the accent color, a light or dark background, and the reel title.
- A live preview using `@remotion/player`. It shows a title card, then one animated card per item (spring and slide-in), then an outro with the item count.
- A "Render MP4" button that calls a local server route, which runs `@remotion/renderer` (bundle, then renderMedia). It writes `out/reel.mp4` and offers it as a download.
- Runs with `bun install && bun run dev`. It needs no API keys and doesn't fetch from X; URLs are only shown as text.

**Out of scope:** fetching post content from X, audio and music, cloud rendering (Lambda), auth, saving projects, and multiple templates.

## Tasks (vertical slices)
1. Scaffold the app in `apps/remotion-bookmark-reel/`. Add bunfig.toml before installing anything, and init shadcn with a minimal preset.
2. Write the Remotion composition (`HighlightsReel`) with props `{title, theme, items[]}`. Make the duration depend on the item count, and add zod prop validation.
3. Build the editor UI with shadcn Card, Input, Textarea, Button and Select, plus the Player preview bound to its state.
4. Build the render endpoint: a Bun server route that bundles the composition and renders the MP4 with progress, plus a download link.
5. Write the README with how to run it, a note about Chrome Headless Shell (Remotion downloads it on first render), and the screenshot and video.
6. Write a minimal test that the composition's props schema accepts the sample JSON and computes the duration correctly.

## Stack
- **Vite + React + TS** (`bunx create-vite`): a one-screen tool, so a full framework isn't needed.
- **Remotion** (`remotion`, `@remotion/player`, `@remotion/bundler`, `@remotion/renderer`): the official way to preview and render video from React.
- **A small Bun server** (`Bun.serve`) for the render API, run alongside Vite with one `dev` script (e.g. `concurrently`, or a Vite proxy).
- **shadcn/ui + Tailwind**: a minimal preset, with components added only as needed.
- **zod**: Remotion's own pattern for composition props.

## Deferred
- Pulling real post text and images from X (needs auth or API).
- Audio beds, more templates, and aspect-ratio presets (9:16 for shorts). Add these after the first slice works.

## Done when
- `bun install && bun run dev` in the app folder opens the editor with the sample reel playing.
- Clicking Render produces a playable MP4.
- The PR includes at least one screenshot of the editor and one video (the rendered MP4 or a screen recording).
