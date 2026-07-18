# eMed Sentinel — MCP server setup & registration

`apps/sentinel-server` is a [Skybridge](https://github.com/alpic-ai/skybridge) app: an MCP
server (5 eMed tools + the `daily-card` MCP App view) and the Session-0 REST API on one
Express server.

## Requirements

- **Node ≥ 22** (the Skybridge CLI uses `fs.globSync`; Node 20 fails with
  `command dev not found`). `nvm use 22` before running.
- `pnpm install` from the repo root.
- No API keys needed — all reads are fixture-backed (`fixtures/sarah.fhir.json`,
  `fixtures/sarah-signals-9d.json`).

## Run locally

```bash
pnpm dev:server        # = skybridge dev -p 3001 --no-open
```

- MCP endpoint: `http://localhost:3001/mcp`
- Skybridge DevTools (render the view, call tools interactively): `http://localhost:3001/`
- REST: `/api/events`, `/api/queue`, `/api/card/:patientId`, `/api/whatsapp/webhook`

Runtime artifacts (both gitignored, created next to the app):

- `apps/sentinel-server/audit.log.json` — every MCP tool call `{timestamp, tool, caller, input_hash}`
- `apps/sentinel-server/queue-store.json` — persisted clinician review queue

## The 5 tools (contracts: `packages/shared-types/src/mcp-tools.ts`)

| Tool | Kind | Behaviour |
|------|------|-----------|
| `get_care_plan` | READ | Care plan from the FHIR fixture; renders the **DailyCard view** |
| `interpret_biomarkers` | READ | 72h glucose/BP/weight interpretation + downsampled charts |
| `order_test_kit` | ACTION | Audits + queues; returns `pending_clinician_review` |
| `request_titration` | ACTION | Audits + queues; returns `pending_clinician_review` |
| `escalate_to_clinician` | ACTION | Audits + queues; returns `queued` |

ACTION tools never execute anything — a clinician approves via `PATCH /api/queue/:id`
(status `approved`/`adjusted` flips the Daily Card to its `resolved` state).

## Quick smoke test (local MCP client via curl)

```bash
curl -s -X POST localhost:3001/mcp \
  -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'

curl -s -X POST localhost:3001/mcp \
  -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"order_test_kit","arguments":{"patient_ref":"pat_sarah_001","kit_type":"hba1c","reason":"confirm HbA1c trend"}}}'

curl -s localhost:3001/api/queue         # the kit order appears here, status "pending"
cat apps/sentinel-server/audit.log.json  # the call is audited here
```

Or use the MCP Inspector: `npx @modelcontextprotocol/inspector` → transport
"Streamable HTTP" → URL `http://localhost:3001/mcp`.

## Register in Claude (dev tunnel)

1. Start with a tunnel:
   ```bash
   pnpm --filter sentinel-server dev:tunnel   # = skybridge dev -p 3001 --no-open --tunnel
   ```
   Copy the forwarding URL it prints (e.g. `https://cool-marmot-fondue-420.alpic.dev`).
   If the built-in tunnel misbehaves: `npx alpic tunnel --port 3001`.
2. In Claude: [Settings → Connectors](https://claude.ai/settings/connectors) →
   **Add Custom Connector** → name `eMed Sentinel`, URL `{tunnel-url}/mcp` → Create.
   (Requires a paid Claude plan.)
3. In a fresh chat, click **+** and select `@eMed Sentinel`, then try:
   - "show me Sarah's day" → `get_care_plan` fires and the Daily Card view renders inline.
   - "should I stop taking Mounjaro? my sugar readings look weird" → `interpret_biomarkers`.
   - "order a confirmatory HbA1c kit" → `order_test_kit` → item visible at
     `GET /api/queue`, appended to `audit.log.json`.

## Register in ChatGPT (P1-4, dev mode)

1. Same tunnel URL. Go to [Apps Settings](https://chatgpt.com/apps#settings/Connectors) →
   **Create App** (enable Developer mode under Settings → Apps → Advanced if missing).
2. Name it, paste `{tunnel-url}/mcp`, Authentication: **No Authentication** → Create.
3. Test by typing `@{app-name}` in a chat.

## DailyCard view

The view is registered on `get_care_plan` (component `daily-card`,
`src/views/daily-card.tsx`). The current `CardSpec` is passed via `_meta` (view-only —
never reaches the model). Until Workstream B ships the `@sentinel/card-ui` renderer the
view shows the raw CardSpec JSON in a `<pre>`; swapping in the real renderer is the
one-line change documented at the top of `daily-card.tsx`.
