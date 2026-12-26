# Bot Office 3D Room — PLAN

**Goal:** A single-user, fully in-browser interactive 3D "Bot Office" — a warm navy-and-gold studio where 8 fleet bots each have a workstation you can fly the camera to, inspect, and poke (cycle status, trigger a Fleet Standup pulse), with a day/night lighting toggle.

**Source:** Queued 3D candidate for the tech-demos fleet (not an X bookmark), so `tracking/seen-bookmarks.json` stays untouched.

## Single-user MVP
- One 3D room rendered with React Three Fiber: wood/glass workstations, navy (`#0B1F3A` / `#13254A`) walls and floor, gold (`#C9A227`) accents, soft shadows.
- 8 bot desks: Jarvis · Chief of Staff, Gekko · CFO, Headline · CMO, Sieve · Correspondence, Trailhead · Outdoors, Studio · Creative, Tech Demos · Playground, Sentinel · Systems. Each has a color-coded status beacon (Active / Focus / Idle) and a glowing monitor.
- Click a desk (or pick a bot in the HUD) → camera eases to that workstation and a compact detail card shows role, live simulated status, a "Cycle status" action, and a "Fleet Standup" pulse that ripples every beacon.
- Camera presets: Overview, Executive Desk, Focus Pod, Top-Down. Touch-friendly Drei `OrbitControls` with sane min/max distance and polar limits.
- Day/Night lighting toggle (warm daylight vs. moody night with emissive monitors), synced with the HUD's light/dark theme.
- Performance chip: live DPR, draw calls, and context status. A "Test context loss" button forces `WEBGL_lose_context` loss/restore to prove the recovery overlay works.
- Responsive: usable at 1280×720 and 360×800, no horizontal overflow, controls never clipped.
- 100% static: runs with `bun install && bun run dev` and as a static build under `/bot-office-3d-room/`.

**Out of scope:** backend/auth, multiplayer presence, external GLB/Draco assets or CDNs (everything is procedural/instanced primitives), physics, post-processing stacks, save/load.

## Tasks (vertical slices)
1. Scaffold `apps/bot-office-3d-room/` (Vite react-ts layout matching sibling apps), with `bunfig.toml` (`[install] minimumReleaseAge = 259200`) committed before any install; add Tailwind 4 + minimalist shadcn-style UI primitives on demand.
2. Data + state slice: `lib/bots.ts` (fleet roster, statuses, desk transforms, camera presets as pure data/functions) with `bun test` coverage for the layout/status/camera math.
3. Scene slice: lazy-loaded `<Canvas dpr={[1,2]}>` behind `<Suspense>`, instanced room geometry (desks, chairs, legs, beacons, floor tiles) targeting < 50 draw calls, soft shadows, day/night rig.
4. Interaction slice: desk raycast click → camera tween (mutating refs in `useFrame`, zero React state in the frame loop), detail card, status cycling, standup pulse, camera preset buttons.
5. Resilience slice: `webglcontextlost` (`preventDefault()`) / `webglcontextrestored` handlers with a visible banner + recovery, `forceContextLoss()` test hook, explicit disposal of imperatively created geometries/materials on unmount.
6. Verify: unit tests + context-loss smoke test pass, `bun run build` clean, headless-browser check at 1280×720 and 360×800 (no console errors, no overflow), screenshot + video for the PR.

## Stack
- **Bun** — repo-standard runtime/package manager; `bun test` for units.
- **Vite + React + TypeScript** — matches every sibling app and `scripts/build-pages.ts` (`bun run build -- --base=/<slug>/`).
- **Tailwind 4 + shadcn/ui (minimalist preset)** — HUD chrome with components pulled in only as needed.
- **Three.js + @react-three/fiber** — declarative scene graph over WebGL with React's component model.
- **@react-three/drei** — `OrbitControls`, `PerformanceMonitor`, and helpers so camera/perf plumbing isn't hand-rolled.

## Deferred (and why)
- GLB/Draco character models — external assets break the "no CDN, static-only" constraint; primitives read better at this scale anyway.
- Post-processing (bloom/SSAO) — heavy on phones; emissive materials + soft shadows get the warmth cheaper.
- Persistent bot state / backend — demo is single-user and stateless by design.
- Walk-mode / WASD navigation — presets + orbit cover the demo's story.

## Done when
- `bun install && bun run dev` opens the office; clicking any desk flies the camera in and the card works.
- All tests pass (including context-loss recovery), build is clean, hosted build works under `/bot-office-3d-room/`.
- One PR with test summary, an active-state screenshot, and a video (presets + desk click + lighting toggle).

## Increment 2 — seated bot figures

**Goal:** the office feels alive — a stylized, fleet-authentic seated bot figure works at every one of the 8 workstations.

- Each figure: torso + head with glowing visor and antenna, role-accent chest panel, two-segment arms with hands at the keyboard, seated legs — built entirely from the shared unit box so all 8 bots cost only two extra `InstancedMesh`es (lit body with per-instance colours + unlit glow).
- Live status body language, zero React state in `useFrame`: `Active` = rhythmic typing + breathing + bright visor; `Focus` = leaned-in + pulsing visor + steady typing; `Idle` = leaned-back, hands on lap, dim visor, slow sway. Pose channels ease between statuses with frame-rate-independent smoothing.
- Fleet Standup: synchronized celebratory head-nod + gold visor flash across all 8 figures, sharing the existing pulse clock.
- Clicking a seated bot selects its workstation exactly like clicking the desk (instanceId → bot picking maps in `lib/figure.ts`).
- Layout adjustments: the per-desk glass privacy pane moved behind the chairs (so typing arms never clip through it) and the desk camera pose widened sideways so a selected bot reads clearly past its monitor.
- Pure pose math lives in `lib/figure.ts` with `bun test` coverage (`tests/figure.test.ts`); disposal + context-loss guarantees unchanged.
