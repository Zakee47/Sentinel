<h1 align="center">eMed Sentinel</h1>

<p align="center">
  <b>Keep the readings on the device. Put the decision in front of a clinician.</b><br>
  <sub>On-device signals → an evidence card → a clinician-gated action</sub>
</p>

<p align="center"><a href="docs/PRD.md">Product spec</a> · <a href="docs/runbook.md">Demo runbook</a></p>

![eMed Sentinel's local patient device and signal simulator](docs/readme/overview.jpg)

## ▍The demo

![The patient device and canned conversation cards in the actual Sentinel web app](docs/readme/demo.gif)

The capture uses the app's fictional fixture and card-review route. It shows the prototype; no patient data or clinical system is involved.

## ▍The problem

Chronic care at home is failing in three specific ways:

1. **Missed critical signals.** At-home biomarker monitoring is inadequate — a building blood-pressure morning surge or a drifting glucose trend is individually dismissible and collectively dangerous, and nobody is watching between appointments.
2. **The adherence cliff.** Half of GLP-1 patients quit in year one, mostly in weeks 4–8 when side effects peak — taking their diabetes and blood-pressure gains with them. Nausea, a skipped dose, and fading engagement are all detectable *before* the patient gives up.
3. **AI that can interpret but not act.** ChatGPT Health, Copilot Health and Google Health Coach can read health data, but they can't titrate a dose, dispatch a test kit, or reach a clinician. And patients rightly don't want to stream raw vitals to a cloud LLM.

Meet **Sarah, 52** — metabolic syndrome: obesity, type 2 diabetes, hypertension, week 5 of a GLP-1 (Mounjaro) escalation. All three failure modes are hitting her at once. She's the single patient this whole system is built around.

## The solution

Sentinel is three layers, each solving one of those problems:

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

### Layer 1 — the missed signal, caught on-device *(→ problem 1)*

An on-device Sentinel runs entirely in the patient's browser: it replays BP, CGM glucose, weight, dose-log and activity streams, and fuses them through three local detectors — **BP morning surge**, **glucose trend**, and **GLP-1 disengagement** (missed dose + stopped weight logging + activity drop). Raw vitals never leave the device; free text is stripped of PII by local OpenMed NER models *before* any network call. Only when a pattern confirms does a de-identified summary leave — and the "quiet pulse" privacy pill shows exactly when ("0 bytes left this device" → "Summary shared — identifiers removed"). Airplane mode proves it.

### Layer 2 — a care surface that meets the patient where they are *(→ problem 2)*

Instead of a static app, Sarah gets a **Daily Card** generated from validated `CardSpec` JSON: on a hard week it leads with her –4.2 kg five-week weight trend (the reason to stay), a BP status chip, "dose with evening meal" guidance, and exactly one primary action — "Ask my care team about slowing the dose." Calm, non-alarmist, adherence-first. Four states: steady → attention → in-Claude → resolved.

### Layer 3 — the action layer, gated by a clinician *(→ problem 3)*

A Skybridge MCP server makes eMed the **clinical actuator any AI assistant can call**. Sarah asks Claude *"should I stop taking Mounjaro?"* — Claude calls `interpret_biomarkers`, and the Daily Card renders natively inside the conversation with a plain-language answer: *slower, not stopped*. Every action tool (`order_test_kit`, `request_titration`, `escalate_to_clinician`) never executes — it drafts a composite item into the clinician review queue with a fused three-lane evidence timeline (BP / glucose / adherence). Dr Patel approves in one tap at `/clinic`; the card flips to resolved. No appointment happened, and no AI acted alone.

## Who it's for

| User | Surface |
|------|---------|
| **Patient** (demo: Sarah, `pat_sarah_001`) | On-device app (`:5173`) + Daily Card in Claude/ChatGPT |
| **Clinician** | Review queue + three-lane evidence chart at `/clinic` |
| **AI assistant** (Claude/ChatGPT) | MCP client — consumer of the tools, never a decision-maker |

## ▍Run it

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
4. A clinician opens `/clinic`, reviews the three-lane evidence chart, and **Approves** the titration hold.
5. The patient's card flips to **resolved** — "Dr Patel has slowed your plan — this is normal, and you're doing well."

Full script with talking points: [docs/runbook.md](docs/runbook.md).
