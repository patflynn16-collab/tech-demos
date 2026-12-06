# Agent rules

These rules apply to coding agents working in this repository.

- Only add or update files under `apps/<slug>/` for the assigned slug. Never touch other apps, `skills/`, or `tracking/` unless you are explicitly asked to.
- First read `skills/project-planning/SKILL.md` and write `apps/<slug>/PLAN.md`.
- Use Bun as the runtime and package manager.
- Start from an official scaffold via `bunx create-*`.
- Every app has its own `bunfig.toml` with `[install]\nminimumReleaseAge = 259200` before any install.
- Use shadcn/ui with a minimalist preset for UI.
- The app must run with `bun install && bun run dev`.
- Open exactly one PR.
- The PR MUST include at least one screenshot AND at least one video of the running app (not optional).
- Never create new repositories.
