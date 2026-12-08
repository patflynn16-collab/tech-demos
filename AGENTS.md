# Agent rules

These rules apply to coding agents working in this repository.

- Only add or update files under `apps/<slug>/` for the assigned slug. Never touch other apps, `skills/`, or `tracking/` unless you are explicitly asked to.
- First read `skills/project-planning/SKILL.md` and write `apps/<slug>/PLAN.md`.
- Use Bun as the runtime and package manager.
- Start from an official scaffold via `bunx create-*`.
- Every app has its own `bunfig.toml` with `[install]\nminimumReleaseAge = 259200` before any install.
- Use shadcn/ui with a minimalist preset for UI.
- The app must run with `bun install && bun run dev`.
- Every app is also deployed as a static build to Cloudflare Pages, served under `https://patflynn-tech-demos.pages.dev/<slug>/`. The deploy workflow (`.github/workflows/deploy-pages.yml` + `scripts/build-pages.ts`) auto-discovers any `apps/<slug>/package.json` with a `build` script and runs `bun run build -- --base=/<slug>/` with `VITE_DEMO_STATIC=1`. So new apps MUST:
  - produce a static `bun run build` (Vite) output that works when served under the `/<slug>/` base path — never hardcode absolute `/...` asset or fetch URLs;
  - gate any server-only features (local Bun servers, render endpoints, live bridges) behind `import.meta.env.VITE_DEMO_STATIC === '1'`, replacing them in the hosted build with an in-browser equivalent or a clear "runs locally: `bun run dev`" note;
  - include a one-line `description` field in `package.json` — the Pages index at `/` lists every app with it.
- Open exactly one PR.
- The PR MUST include at least one screenshot AND at least one video of the running app (not optional).
- Never create new repositories.
