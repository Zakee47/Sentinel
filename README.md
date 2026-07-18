# eMed Sentinel

**A three-layer standing care agent for at-home chronic condition management** — hypertension, type 2 diabetes, and GLP-1 weight care. Sentinel watches a patient's vitals continuously on their own device, surfaces a calm daily care card, and lets AI assistants (Claude / ChatGPT) act as the patient's conversation surface — with every clinical action gated behind human clinician review.

Full product spec: [docs/PRD.md](docs/PRD.md) · Demo script: [docs/runbook.md](docs/runbook.md)

## Architecture

```
┌─────────────────────────┐   de-identified events only   ┌──────────────────────────┐
│ Layer 1 — On-device      │ ────────────────────────────▶ │ Layer 3 — MCP server      │
│ (patient's browser)      │                               │ (Skybridge, 5 tools)      │
│ · signal simulator       │                               │ · audit log               │
│ · 3 clinical detectors   │                               │ · clinician review queue  │
│ · OpenMed NER/PII        │                               │ · /clinic evidence chart  │
│   redaction (WebGPU/WASM)│                               └────────────┬─────────────┘
│ · privacy pill +         │                                            │ CardSpec JSON
│   airplane mode          │   ┌──────────────────────────┐             ▼
└─────────────────────────┘   │ Layer 2 — Daily Card      │◀── rendered natively inside
                              │ (generative patient UI)   │    Claude / ChatGPT via MCP Apps
                              └──────────────────────────┘
```

- **Layer 1 — On-device Sentinel**: raw biometrics (BP, CGM glucose, weight, GLP-1 doses, activity) never leave the browser. Detectors for BP morning surge, glucose trend, and GLP-1 disengagement run locally; free text is PII-redacted by on-device OpenMed models before any network call.
- **Layer 2 — Daily Card**: a generative patient UI rendered from validated `CardSpec` JSON (6 block types, 4 states: steady / attention / in-Claude / resolved). Calm, non-alarmist, one primary action max.
- **Layer 3 — MCP clinical actuator**: a Skybridge MCP server exposing 5 tools that Claude/ChatGPT can call. Read tools return CardSpecs (rendered as a visual app view in the chat); action tools never execute — they queue items for clinician approval and append to `audit.log.json`.

## Who it's for

| User | Surface |
|------|---------|
| **Patient** (demo: Sarah, `pat_sarah_001`) | On-device app (`:5173`) + Daily Card in Claude/ChatGPT |
| **Clinician** | Review queue + three-lane evidence chart at `/clinic` |
| **AI assistant** (Claude/ChatGPT) | MCP client — consumer of the tools, never a decision-maker |

## Quick start

Requires **Node ≥ 22** and pnpm 9.

```bash
pnpm install
pnpm dev:all        # server :3001 (MCP + REST + /clinic) and patient web :5173
# or
pnpm demo           # one-command demo boot (see docs/runbook.md)
```

No API keys needed — everything defaults to fixture mode (`USE_FIXTURE=1`).

| URL | What |
|-----|------|
| http://localhost:5173 | Patient device: simulator (1x / 60x / jump-to-day-9), detectors, privacy pill, airplane mode |
| http://localhost:5173/#/dev/cards | Card renderer review — all 4 canned states |
| http://localhost:3001/clinic | Clinician queue + evidence chart (Approve / Adjust / Decline) |
| http://localhost:3001/mcp | MCP endpoint (register in Claude/ChatGPT) |

Other commands: `pnpm typecheck` · `pnpm test` · `pnpm models:download` (prefetch OpenMed ONNX weights) · `pnpm fixtures:signals` (regenerate the 9-day signal fixture).

## Using it from Claude / ChatGPT

Expose the server publicly (`pnpm --filter sentinel-server dev:tunnel`, or deploy — see [docs/deploy.md](docs/deploy.md)), then:

- **Claude**: Settings → Connectors → Add remote MCP server → paste `https://<your-url>/mcp`
- **ChatGPT**: Settings → Apps & Connectors → enable Developer mode → Create connector → same URL, no auth

Then prompt: *"Show me the daily care card for patient `pat_sarah_001` using get_care_plan."* The Daily Card renders as a visual view inline in the chat. Detailed steps: [docs/mcp-setup.md](docs/mcp-setup.md).

### MCP tools

| Tool | Type | Behavior |
|------|------|----------|
| `get_care_plan` | read | Returns the patient's current CardSpec (visual Daily Card view) |
| `interpret_biomarkers` | read | Interprets recent trends into a CardSpec |
| `order_test_kit` | action | Queues an at-home test kit order for clinician review |
| `request_titration` | action | Queues a dose-change request for clinician review |
| `escalate_to_clinician` | action | Creates an escalation queue item |

Action tools **never execute** — they return `pending_clinician_review` / `queued` and appear in `/clinic`.

## Repository layout

| Path | Purpose |
|------|---------|
| `packages/shared-types` | Interface contracts: `SentinelEvent`, `CardSpec`, `QueueItem`, MCP schemas (zod + TS) |
| `packages/card-ui` | CardSpec renderer (6 block types) + design tokens (`tokens.css`) |
| `apps/sentinel-server` | Skybridge MCP server: 5 tools, Daily Card view, REST, clinician queue, Medplum/FHIR |
| `apps/sentinel-web` | Patient device sim: signal simulator, detectors, on-device OpenMed pipeline |
| `fixtures/` | Sarah's FHIR bundle, 9-day signals, PII test strings, canned CardSpecs |
| `docs/` | PRD, runbook, MCP setup, deploy guide, Medplum notes |
| `scripts/` | Demo boot, signal generation, model download, Medplum seeding |

## Privacy rules (enforced by design — PRD §3.3)

1. Raw vitals streams exist **only** in browser memory; never POSTed.
2. Free text passes through the on-device OpenMed redaction pipeline **before** any network call.
3. Patient identity is an opaque token (`pat_sarah_001`); re-identification happens only in the clinician UI.
4. Every MCP tool call is appended to `audit.log.json`.
5. All clinical actions return `pending_clinician_review` — nothing executes without queue approval.

## Demo golden path

1. Open the patient app, hit **Jump to day 9** — all three detectors fire (BP morning surge ↔ headache correlation, glucose trend, GLP-1 disengagement).
2. Watch the privacy pill: only de-identified aggregate events leave the device (try airplane mode to prove it).
3. The Daily Card flips to **attention**; ask Claude about it via the MCP tools.
4. A clinician opens `/clinic`, reviews the three-lane evidence chart, and **Approves** the titration.
5. The patient's card flips to **resolved**.

Full script with talking points: [docs/runbook.md](docs/runbook.md).
