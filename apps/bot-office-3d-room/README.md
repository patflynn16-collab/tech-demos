# Bot Office · 3D Room

An interactive 3D "Bot Office" rendered fully in-browser with Three.js, React Three Fiber and Drei: a warm navy-and-gold studio where 8 fleet bots (Jarvis, Gekko, Headline, Sieve, Trailhead, Studio, Tech Demos, Sentinel) each have a wood-and-glass workstation with a live status beacon.

## Run it

```sh
bun install && bun run dev
```

Then open http://localhost:5173. Static build: `bun run build` (the repo's Pages workflow builds it with `--base=/bot-office-3d-room/`). Hosted at https://patflynn-tech-demos.pages.dev/bot-office-3d-room/ — everything runs client-side, so the hosted build is the full demo.

## What you can do

- **Click any desk** in the 3D scene (or pick a bot from the roster) — the camera flies over and a detail card shows the bot's role and live simulated status, with actions to cycle its status or trigger a **Fleet Standup** pulse that ripples a gold wave across every beacon.
- **Camera presets:** Overview, Executive Desk, Focus Pod, Top-Down, plus touch-friendly orbit/pan/zoom.
- **Day/Night toggle** swaps the whole lighting rig (warm daylight vs. moody night with glowing monitors) and the HUD theme.
- **Performance chip** shows live DPR, draw calls and fps. **Test GPU loss** forces a real WebGL context loss + restore to demo the recovery overlay.

## Engineering notes

- `<Canvas dpr={[1, 2]}>` + Drei `PerformanceMonitor` steps the DPR ceiling down on sustained slow frames (phones) and back up when healthy.
- All repeated geometry (floor tiles, desks, legs, chairs, monitors, beacons, plants…) is `InstancedMesh` built from a handful of shared unit geometries — the room draws in **~18 calls** including shadow passes (< 50 target).
- Frame loops mutate Three.js objects via refs only; no React state is set inside `useFrame`.
- Shared geometries/materials and the procedural wood `CanvasTexture` are created imperatively once, marked `dispose={null}` on meshes, and explicitly disposed on unmount (texture disposed separately from its material).
- `webglcontextlost` is handled with `preventDefault()` (required for the browser to restore) + `webglcontextrestored`, surfacing a fallback overlay so backgrounded mobile tabs never leave a silent blank canvas. The wiring is unit-smoke-tested in `tests/context-loss.test.ts`.

## Tests

```sh
bun test   # roster/layout/camera math + context-loss recovery smoke test
```
