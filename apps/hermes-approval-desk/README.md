# Hermes Approval Desk

A single-user web desk for briefing a locally running [Hermes Agent](https://github.com/NousResearch/hermes-agent)
(Nous Research, v1.0.0 "Olympus"). Type a request, let a deterministic splitter break it into 1–5
editable job briefs, run them, and watch every step and tool call stream live. Any command run or
file write pauses at an **Allow / Deny** card until you decide.

When no Hermes gateway is detected, the desk runs in **mock mode**: it replays a bundled sample run
(`server/fixtures/sample-run.json`) with realistic timing, including at least two approval stops.
No API keys are needed.

## Run it

```bash
bun install
bun run dev
```

Open http://localhost:5173. One `dev` command starts both halves:

- a Bun bridge server on `127.0.0.1:8787` (run orchestration, SSE, approval decisions)
- the Vite dev server on `localhost:5173`, proxying `/api` to the bridge

```bash
bun test   # splitter, event schema, approval gate (incl. "deny actually blocks")
```

## How it works

```
browser ──(POST /api/runs, SSE /api/runs/:id/events, POST …/approvals/:id)──▶ Bun bridge
                                                                                  │
                                                        mock adapter ◀────────────┤
                                                        (fixture replay)          │
                                                        live adapter ◀────────────┘
                                                        (Hermes API server, see below)
```

Both adapters emit one normalized, zod-validated event stream
(`src/shared/events.ts`): `run.started`, `brief.started`, `step`, `tool.call`,
`approval.request`, `approval.decision`, `tool.result`, `brief.completed`,
`run.completed`, `error`. The UI renders that stream and never cares which
adapter produced it.

- **Splitter** (`src/shared/splitter.ts`): rule-based — lines / numbered lists first, then
  sequence connectors ("then", "after that", …), then sentence boundaries. Capped at 5 briefs;
  extras merge into the last. No LLM.
- **Approval gate** (`src/shared/approval.ts`): command tools (`terminal`, `bash`, …) and
  file-write tools (`write_file`, `edit_file`, …) require approval. A pending approval blocks the
  adapter until a decision arrives; **Deny always resolves `blocked: true`** and the gated action
  is skipped with a `BLOCKED:` result.
- **Mock adapter** (`server/mock-adapter.ts`): maps each of your briefs onto a scripted fixture
  segment (substituting your brief's title/prompt), honors Allow / Deny for real, and emits a
  denial step when you block something. A single-brief run uses the segment that contains both a
  command stop and a file-write stop, so every mock run has ≥ 2 approvals.

## Live mode (real Hermes Agent)

### What Hermes actually exposes

Researched against the actual `NousResearch/hermes-agent` repository and docs
(v1.0.0, Dec 8 2026). Hermes offers several local surfaces: an interactive CLI
(`hermes chat`), a gateway with messaging-platform channels, and — what this desk uses — an
**OpenAI-compatible API server** with a **Runs API** designed for exactly this kind of external
dashboard (documented in `website/docs/user-guide/features/api-server.md` of that repo):

| Endpoint | Used for |
| --- | --- |
| `GET /health` | detection (no auth) |
| `GET /v1/capabilities` | feature discovery — advertises `run_approval`, `run_events_sse`, … |
| `POST /v1/runs` | submit one brief as an agent run → `run_id` |
| `GET /v1/runs/{id}/events` | SSE: `message.delta`, `message.interim`, `tool.started`, `tool.completed`, `approval.request`, `run.completed` / `run.failed` / `run.cancelled` |
| `GET /v1/runs/{id}` | run status; `pending_controls` carries `prompt_id` + `execution_generation` while the run is parked `waiting_for_approval` |
| `POST /v1/runs/{id}/approval` | resolve the pause: `{"request_id": "<prompt_id>", "execution_generation": N, "choice": "once" \| "deny"}` — `once` runs the tool, `deny` blocks it |

So approval interception **is** supported through a documented interface: when Hermes' own
approval policy gates a tool call, the run emits `approval.request` and parks until
`POST /v1/runs/{id}/approval` answers it. A denied tool surfaces as a `tool.completed` event whose
result preview starts with `BLOCKED:`.

### Enabling it

1. Install Hermes Agent:

   ```powershell
   # Windows (PowerShell)
   iex (irm https://hermesagent.com/install.ps1)
   ```

   ```bash
   # Mac / WSL2
   curl -fsSL https://hermesagent.com/install.sh | bash
   ```

2. Run `hermes setup` to configure a model provider.
3. Enable the API server in the Hermes `.env` — `%LOCALAPPDATA%\hermes\.env` on Windows,
   `~/.hermes/.env` otherwise. The key must be **at least 16 characters**:

   ```bash
   API_SERVER_ENABLED=true
   API_SERVER_KEY=change-me-local-dev-key
   ```

4. Set manual approvals in the Hermes `config.yaml` (next to the `.env`), so gated commands
   actually pause instead of being auto-decided:

   ```yaml
   approvals:
     mode: manual
   ```

5. Start the gateway: `hermes gateway` (listens on `http://127.0.0.1:8642`).
6. Start the desk with the same key, then open http://localhost:5173:

   ```bash
   HERMES_API_KEY=change-me-local-dev-key bun run dev
   # optional: HERMES_BASE_URL=http://127.0.0.1:8642
   ```

The desk auto-detects the gateway on startup (`/health`, then `/v1/capabilities`) and shows a
**Live · Hermes connected** badge — in that state new runs are sent to Hermes (`mode: "live"`);
without a reachable, authenticated gateway it falls back to mock mode. Briefs are submitted
sequentially, one Hermes run per brief. No CORS setup is needed — the browser only ever talks to
the local bridge, which talks to Hermes server-to-server.

Three things to expect in live mode:

- **Hermes pauses only on commands it flags as dangerous** (its own approval policy). Ordinary
  file writes do **not** pause in live mode — the desk's stricter command+file-write gate fully
  applies in mock mode only.
- **Unattended approvals time out after 300 s**: Hermes auto-denies the prompt, the desk marks
  the card denied and says so on the timeline.
- If you answer a card after it was already resolved (for example after that timeout), Hermes
  returns HTTP 409 and the desk explains the approval went stale instead of erroring out.

### Honest limitations

- **In live mode, Hermes decides what pauses — not this desk.** The desk surfaces and answers
  Hermes' own approval prompts (dangerous-command approvals, MCP trust gates, skill-write gates).
  It cannot force a pause on a tool call that Hermes' policy considers safe. For maximum gating,
  set Hermes' approval mode to `manual` (the `/approvals manual` command); `--yolo` or
  `/approvals off` disables prompts entirely and the desk will simply see no approval stops.
  The desk's own `requiresApproval` gate fully applies in mock mode only.
- **The live field mapping is built from the v1.0.0 docs but has not been exercised against a
  real install in this repository's CI** — there is no Hermes gateway (or model provider key)
  in this environment. The adapter is defensive: it reads the approval identity from the
  `approval.request` payload and falls back to `pending_controls` on the run status, and treats
  unknown SSE event types as noise. If a field drifts, `server/live-adapter.ts` is the one file
  to adjust.
- Allow maps to choice `once` — the desk intentionally never answers `always`, so nothing is
  permanently allowlisted from this UI.

## Project layout

```
server/            Bun bridge: routes (index.ts), run registry, mock + live adapters, fixture
src/shared/        events (zod), splitter, approval gate — shared by server, client, tests
src/components/    BriefEditor, Timeline (+ shadcn/ui primitives)
src/hooks/         useRun — SSE subscription + pending-approval tracking
tests/             bun test suites for splitter, event schema, approval gate
```
