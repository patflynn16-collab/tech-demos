# Sedona Sun & Shadow Lot Explorer — PLAN

**Goal:** An interactive 3D Sedona sun-angle and shadow simulator for evaluating desert home lots, patio shade, and red-rock views across time of day and seasons, 100% in the browser.

## Single-user MVP
- One procedural 3D lot rendered with React Three Fiber: a modern Southwest single-story home with an outdoor patio, optional pergola/shade canopy, compass rose, desert terrain with instanced agave/saguaro/boulders, and layered red-rock mesas (terracotta/ochre strata) on the horizon. All geometry is procedural/instanced primitives — no GLB, Draco, or tile CDNs.
- Real solar altitude & azimuth for **Sedona, AZ (34.8697° N, 111.7610° W, MST — no DST)** computed from NOAA-style declination + equation-of-time math, driving a shadow-casting directional sun, a visible sun disc + day-arc, and a sky/ambient palette that shifts through golden sunrise → bright desert midday → red-rock sunset → twilight/night.
- **Controls (responsive HUD, desktop 1280×720 and phone 360×800, zero overflow/overlap):** time-of-day scrubber (5:30 AM–8:30 PM MST) with Play/Pause sun sweep; season selector (Summer Solstice Jun 21 · Equinox Mar/Sep 21 · Winter Solstice Dec 21); lot orientation selector (patio faces N/E/S/W) rotating the lot relative to sun and views; pergola toggle; camera presets (Lot Overview, Patio View, Red-Rock Vista, Top-Down Sun Map) plus touch-friendly `OrbitControls`.
- **Live Sun & Shade readout:** solar altitude/azimuth, estimated patio sun/shade status ("Full Morning Sun", "Pergola Shaded", "Golden Hour", …), compact performance chip (DPR · draws · fps) and a "Test GPU loss" button proving context-loss recovery.
- Engineering bar: `<Canvas dpr={[1,2]}>` + Drei `PerformanceMonitor` DPR step-down; `InstancedMesh` everywhere repetition exists (< 50 draw calls); zero React state writes inside `useFrame` (time sweep + readouts mutate refs/DOM directly); lazy-loaded Canvas chunk behind `<Suspense>`; explicit disposal of imperative geometries/materials/textures with `dispose={null}` on shared assets; `webglcontextlost` (`preventDefault()`) / `webglcontextrestored` with a fallback overlay.
- 100% static: `bun install && bun run dev` locally; hosted build works under `/sedona-sun-shadow/` (no server features, so `VITE_DEMO_STATIC` needs no gating).

**Out of scope:** backend/auth, accounts, saved lots; external GLB/Draco/tile CDN assets (procedural/instanced primitives only); real parcel/terrain data (representative lot at Sedona's latitude 34.8697° N); atmospheric scattering/post-processing stacks; multi-lot comparison.

## Tasks (vertical slices)
1. Scaffold `apps/sedona-sun-shadow/` from `bunx create-vite` (react-ts), matching sibling-app conventions (no `base` in vite config — Pages build passes `--base=/sedona-sun-shadow/`), with `bunfig.toml` (`[install] minimumReleaseAge = 259200`) committed before any install; Tailwind 4 + minimalist shadcn-style UI primitives.
2. Solar slice: `lib/solar.ts` — declination, equation of time, altitude/azimuth for Sedona's lat/lon at MST clock time, sun direction vector, day-arc sampling — plus `lib/lot.ts` patio sun/shade classifier and camera/orientation data. `bun test` coverage for solstice/equinox noon altitudes, azimuth east→south→west progression, and shade states.
3. Scene slice: lazy `<Canvas>` with instanced mesas, desert foliage, boulders, home, patio, pergola slats; directional sun + sky palette driven from a ref channel in `useFrame` (no React state); sun disc + arc; soft shadows across the patio.
4. Interaction slice: HUD with scrubber/play, season, orientation, pergola, camera presets (CameraRig lerp), live readout card written via DOM refs.
5. Resilience slice: context-loss handlers + overlay, `forceContextLoss()` test hook, `PerformanceMonitor` DPR stepping, explicit GPU disposal on unmount.
6. Verify: unit + smoke tests green, `tsc`/lint/build clean, `scripts/build-pages.ts` picks up the slug, headless Chromium at 1280×720 and 360×800 (zero console/page errors, no overflow), screenshot + video for the one PR.

## Stack
- **Bun** — repo-standard runtime/package manager/test runner (`bun test`).
- **Vite** — repo-standard bundler; sub-path hosting via `--base=/sedona-sun-shadow/` from the Pages build.
- **React + TypeScript** — typed component model shared by every sibling app.
- **Tailwind 4 + shadcn/ui-style minimalist primitives** — compact HUD chrome (Button/Card) without a component-kitchen-sink.
- **Three.js** — WebGL renderer with real-time shadow mapping for the core sun/shadow story.
- **@react-three/fiber** — declarative scene graph + `useFrame` ref-mutation loop.
- **@react-three/drei** — `OrbitControls` and `PerformanceMonitor` so camera/perf plumbing isn't hand-rolled.

## Deferred (and why)
- Real Sedona terrain/parcel data (USGS DEM, map tiles) — external data dependencies break the static, no-CDN constraint; stylized procedural mesas tell the same story.
- Minute-accurate ephemeris (SPA/astronomy-engine) — NOAA-style approximation is within ~1° for the demo's purpose; a dependency isn't worth it.
- Horizon occlusion by the mesas in the shade readout — readout models the house/pergola only; mesa silhouettes are visual backdrop.
- Post-processing (bloom/god-rays/SSAO) — too heavy for phones; palette-lerped lighting gets the golden-hour feel cheaper.
- Saving/sharing lot configurations — single-user, stateless demo by design.

## Done when
- Scrubbing time sweeps the sun and shadows live; seasons visibly change the arc (high summer noon vs. low winter noon); rotating the lot changes when the patio gets sun; pergola toggle flips the readout to "Pergola Shaded".
- All tests pass (solar math + context-loss smoke), build is clean, hosted build works under `/sedona-sun-shadow/`.
- One PR with test summary, an active-state screenshot, and a video (scrub, season switch, pergola toggle, camera presets).
