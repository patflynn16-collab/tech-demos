# Hermes Approval Desk — PLAN

**Goal:** A single-user web desk where you type a request. The desk splits it into short job briefs, hands each one to a locally running Hermes Agent (Nous Research, v1.0.0 "Olympus"), streams every step and tool call live, and stops anything risky (commands, file writes) at an Allow / Deny card.

**Source:** https://x.com/0xMorlex/status/2129962823954378890 ("Grok plans, Hermes does the work"). About 2,500 posts on X mentioned Hermes Agent in the week before Dec 8, 2026, and v1.0.0 shipped Dec 8.

## Single-user MVP
- A request box. A deterministic, rule-based splitter turns the request into 1–5 job briefs, which you can edit before running. No LLM key is needed.
- A run view with a live timeline per brief: thinking/step events, tool calls with their arguments, and results.
- Approval gate: any tool call that runs a command or writes a file pauses at an Allow / Deny card. Deny sends a refusal back to the agent, or skips the step in mock mode.
- **Mock mode** is the default when Hermes isn't detected. It replays a bundled sample run (JSON fixture) with realistic timing, including at least two approval stops.
- **Live mode:** first research which local interface Hermes Agent actually exposes (CLI, HTTP/OpenAI-compatible API server, MCP, or ACP). Connect only to that and document it in the README. If no programmatic interface supports approval interception, live mode runs through the real interface and the README says so honestly. Don't invent an API.
- Runs with `bun install && bun run dev`. It needs no API keys.

**Out of scope:** installing Hermes for the user, multiple users or auth, saving run history, remote or hosted agents, and LLM-based planning.

## Tasks (vertical slices)
1. Scaffold in `apps/hermes-approval-desk/`. Add bunfig.toml before any install, and init shadcn with a minimal preset.
2. Define the event model: a typed event stream (step, tool_call, approval_request, approval_decision, result, error), validated with zod.
3. Build the mock adapter: replay the fixture as a stream and honor Allow / Deny decisions.
4. Build the UI: request box, brief editor, timeline and approval cards (shadcn Card, Button, Badge, Textarea, ScrollArea).
5. Build the live adapter: a small Bun server that bridges to the real Hermes interface and streams to the browser over SSE or WebSocket. It auto-detects Hermes and falls back to mock mode.
6. Write the README covering how to run it, how to enable live mode, and the screenshot and video.
7. Write minimal tests for the brief splitter, event schema validation, and the approval gate logic (that Deny actually blocks).

## Stack
- **Vite + React + TS** (`bunx create-vite`): a one-screen tool.
- **Bun.serve** as the bridge and SSE server, with one `dev` script running both.
- **shadcn/ui + Tailwind** with a minimal preset.
- **zod** for event validation.

## Deferred
- An LLM planner (for example Grok) for splitting briefs, persisted history, and multiple agents in parallel. Add these after the first slice works.

## Done when
- `bun install && bun run dev` opens the desk, and mock mode plays a sample run with working Allow / Deny cards.
- Tests pass.
- The README documents the real Hermes interface used, or why live mode is limited.
- The PR includes at least one screenshot and one video of the running app.
