# Sedona Sun & Shadow · Lot Explorer

An interactive 3D sun-angle and shadow simulator for evaluating desert home lots in **Sedona, Arizona (34.8697° N, 111.761° W, MST)** — rendered fully in-browser with Three.js, React Three Fiber and Drei. Scrub the time of day, switch seasons, rotate the lot and toggle a pergola to see exactly when the patio gets sun, shade, or golden-hour light against procedural red-rock mesas.

## Run it

```sh
bun install && bun run dev
```

Then open http://localhost:5173. Static build: `bun run build` (the repo's Pages workflow builds it with `--base=/sedona-sun-shadow/`). Hosted at https://patflynn-tech-demos.pages.dev/sedona-sun-shadow/ — everything runs client-side, so the hosted build is the full demo.

## What you can do

- **Scrub time of day** (5:30 AM – 8:30 PM MST) or hit **Play** for an automatic sun sweep — real NOAA-style solar altitude/azimuth math drives the shadow-casting sun, a visible sun disc + day-arc, and a sky palette that shifts from golden sunrise through bright desert midday to red-rock sunset and twilight.
- **Switch seasons:** Summer Solstice (Jun 21), Spring/Fall Equinox (Mar/Sep 21), Winter Solstice (Dec 21) — watch the noon sun drop from ~78.6° to ~31.7° and the shadows stretch.
- **Rotate the lot** (patio faces N / E / S / W) relative to the sun and the red-rock views; a world-fixed compass rose keeps you oriented.
- **Toggle the pergola** to compare an open patio against slat-shade cover.
- **Camera presets:** Lot Overview, Patio View, Red-Rock Vista, Top-Down Sun Map, plus touch-friendly orbit/pan/zoom.
- **Live Sun & Shade readout:** solar altitude/azimuth and an estimated patio status ("Full Morning Sun", "Pergola Shaded", "Golden Hour", "House-Shaded Patio"…). **Performance chip** shows live DPR, draw calls and fps; **Test GPU loss** forces a real WebGL context loss + restore to demo the recovery overlay.

## Engineering notes

- `<Canvas dpr={[1, 2]}>` + Drei `PerformanceMonitor` steps the DPR ceiling down on sustained slow frames (phones) and back up when healthy.
- All repeated geometry (mesa strata, boulders, agave leaves, saguaro segments, house/patio boxes, pergola slats…) is `InstancedMesh` built from a handful of shared unit geometries — the scene draws in **~17 calls** including shadow passes (< 50 target).
- The sun sweep, sky palette, shadow light and HUD readout update in `useFrame` by mutating Three.js objects and DOM refs through a shared mutable channel — no React state is ever set inside the frame loop, and scrubbing never re-renders React.
- Shared geometries/materials and the procedural `CanvasTexture`s (desert dirt, compass rose) are created imperatively once, marked `dispose={null}` on meshes, and explicitly disposed on unmount (textures disposed separately from their materials; the season sun-arc line disposes its geometry/material too).
- `webglcontextlost` is handled with `preventDefault()` (required for the browser to restore) + `webglcontextrestored`, surfacing a fallback overlay so backgrounded mobile tabs never leave a silent blank canvas. The wiring is unit-smoke-tested in `tests/context-loss.test.ts`.
- The 3D chunk is lazy-loaded behind `<Suspense>`, keeping the initial bundle light.

## Tests

```sh
bun test   # Sedona solar math, patio shade classifier, sky palette, context-loss recovery smoke test
```
