# eMed Sentinel

Three-layer standing care agent for at-home chronic condition management. Full spec: [docs/PRD.md](docs/PRD.md).

- **Layer 1** — on-device Sentinel: browser (WebGPU) OpenMed NER + PHI redaction, signal simulator, three detectors. Nothing raw leaves the device.
- **Layer 2** — generative UI + voice: Daily Card rendered from `CardSpec` JSON, WhatsApp voice notes (ElevenLabs).
- **Layer 3** — MCP bridge: Skybridge MCP server (5 tools) rendering the card inside Claude, gated by an async clinician review queue.

## Layout

| Path | Purpose | Workstream |
|------|---------|-----------|
| `packages/shared-types` | §5 interface contracts (zod + TS) — build against these verbatim | 0 |
| `packages/card-ui` | CardSpec renderer + design tokens (`tokens.css`) | B |
| `apps/sentinel-server` | Skybridge app: MCP tools, views, REST, queue, integrations | A, B (/clinic), D (integrations) |
| `apps/sentinel-web` | Patient device sim: simulator, detectors, OpenMed pipeline | C |
| `fixtures/` | Sarah's FHIR bundle, 9-day signals, PII test strings, canned CardSpecs, scripts | 0 |
| `docs/PRD.md` | The complete build specification | — |

## Quick start

```bash
pnpm install
cp .env.example .env      # fill keys, or leave USE_FIXTURE=1 for fixture mode
pnpm dev:all              # server :3001 + web :5173
```

Other commands: `pnpm typecheck`, `pnpm test`, `pnpm fixtures:signals` (regenerate the 9-day signal fixture).

## Rules (enforced — PRD §3.3)

1. Raw vitals streams exist ONLY in browser memory; never POSTed.
2. Free text passes through the OpenMed pipeline BEFORE any network call.
3. Patient identity is an opaque token (`pat_sarah_001`); re-identification only in clinician UI.
4. Every MCP tool call is appended to `audit.log.json`.
5. All clinical actions return `pending_clinician_review` — nothing executes without queue approval.
