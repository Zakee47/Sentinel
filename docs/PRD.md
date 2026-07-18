# eMed Sentinel — PRD, Technical Architecture & Design Plan

**Purpose of this document:** Complete build specification for the eMed hackathon (Fri 19:00 → Sat 15:00, ~20 working hours). Written to be fed to Devin (and/or Claude Code) as parallel agent workstreams. Each workstream is independently runnable; the interface contracts in §5 are the only shared dependencies and MUST be built first (or mocked against exactly as specified).

---

## 1. Product summary

**Product name:** eMed Sentinel
**One-liner:** A three-layer standing care agent for at-home chronic condition management: an on-device clinical AI that watches biomarkers privately, a generative UI that renders a different care surface every day, and an MCP bridge that makes eMed the clinical actuator any AI assistant can call — with every action gated by an asynchronous clinician review queue.

**Why eMed wins with this:** ChatGPT Health, Copilot Health and Google Health Coach can interpret health data but cannot act — no prescribing, no titration, no test dispatch. eMed owns the action layer (clinicians, at-home diagnostics logistics, prescribing, a 90% adherence engine vs 40–60% industry average). Sentinel turns that into an agentic, always-on product and a distribution strategy (eMed inside every assistant via MCP).

**Demo persona (ONE patient, THREE conditions, one continuous story — everything is built around her):**
- Sarah, 52, metabolic syndrome: obesity (BMI 34), Type 2 diabetes (HbA1c 7.2%), hypertension.
- Medications: Mounjaro (tirzepatide — licensed for both T2D and weight) week 5, just escalated 2.5→5mg; metformin; ramipril 5mg.
- On the eMed GLP-1 programme with T2D + BP monitoring add-ons. Devices: CGM (simulated), BP cuff (simulated), smart scale, wearable (steps/sleep).
- Channels: Sentinel web surface + WhatsApp voice notes.

**Condition → architecture-layer mapping (the demo's organising principle — each condition showcases exactly one layer):**

| Condition | Layer showcased | Challenge-brief line it answers | Demo beat |
|-----------|----------------|--------------------------------|-----------|
| **Hypertension** | Layer 1 — on-device Sentinel | "Inadequate at-home biomarker monitoring… missed critical signals" | Morning BP surge pattern detected locally, network-silent |
| **Type 2 diabetes** | Layer 3 — MCP bridge + clinician queue | "Turn complex health data into simple, actionable advice" / "connect patients with clinical teams without appointments" | Glucose trend interpreted inside Claude; evidence-attached async review |
| **GLP-1 titration cliff** | Layer 2 — voice + generative UI | "Support through long programmes… make adherence effortless… coaching that feels human" | Nausea + skipped dose + engagement fade caught; WhatsApp save; dose-hold |

Rationale: obesity + T2D + hypertension cluster as metabolic syndrome — this comorbid patient IS eMed's core population, and one patient keeps the demo a single 5-minute loop instead of three fragmented vignettes. The clinical thread that ties all three: weeks 4–8 of GLP-1 escalation is where side effects peak, adherence collapses industry-wide (~30–50% year-one discontinuation, GI side effects a leading driver), and where dropping out forfeits the downstream glucose AND blood-pressure gains. Sentinel catches the fade before the patient quits.

**The golden-path demo script (5 minutes, three acts = three conditions = three layers; every P0 exists to serve a beat here):**

*Act 1 — Hypertension: the missed critical signal (Layer 1, on-device Sentinel).*
1. **Overnight/morning (simulated at 60x):** Sarah's home BP readings show a building morning-surge pattern — three consecutive mornings ≥ 150/95 alongside a subtle resting-heart-rate rise, individually dismissible, collectively significant. The on-device Sentinel fuses them and flags it. Browser network tab is OPEN and EMPTY — nothing left the device. The quiet-pulse pill reads "0 bytes left this device." Only when the pattern confirms does a de-identified summary leave (pill flips: "Summary shared — identifiers removed").

*Act 2 — GLP-1 titration cliff: the adherence save (Layer 2, voice + generative UI).*
2. **Same morning, second signal:** Sentinel has also detected a disengagement signature — Wednesday's dose window passed unconfirmed, weight logging stopped 4 days ago, activity down 40%. Sarah gets ONE WhatsApp voice note covering both, warm and non-alarming: "Week five is genuinely the hardest week… nausea after a dose increase is really common and it settles. Your blood pressure's been running a bit high in the mornings too, so I've asked Dr Patel to look at your week. One small thing today: take your dose in the evening with a lighter dinner. Send me a voice note back about how the queasiness has been."
3. **Her daily card has morphed:** leads with the –4.2kg five-week weight trend (the reason to stay), BP status chip, "dose with evening meal" guidance, and one primary action: "Ask my care team about slowing the dose."
4. **Sarah replies with a voice note:** "yeah been queasy most evenings since the new pen, nearly skipped this week's jab, my head's been a bit thumpy in the mornings too." Live on stage: transcript → OpenMed NER lights up *queasy* [SYMPTOM], *pen/jab* [DRUG-ADMIN], *head thumpy* [SYMPTOM — correlates with the BP flag], PHI stripped → structured side-effect + symptom report emitted.

*Act 3 — Type 2 diabetes: complex data → simple advice, no appointment (Layer 3, MCP bridge).*
5. **Sarah asks Claude:** "should I stop taking Mounjaro? the nausea is horrible and my sugar readings look weird" → Claude calls the eMed MCP App → `interpret_biomarkers` fuses her 72h glucose trend (mild dawn elevation, TIR 68%) with the side-effect report → the daily card renders NATIVELY inside the Claude conversation with a plain-language read: staying on tirzepatide protects both her glucose and the BP improvement; the answer is slower, not stopped. She taps "Ask my care team."
6. **Clinician queue:** Dr Patel opens the review inbox — ONE composite item, agent-drafted: *hold at 5mg an extra 2 weeks + anti-nausea guidance + add 7-day BP monitoring focus + HbA1c confirmatory kit* — with the fused evidence timeline (BP mornings, glucose trace, dose gap, voice-note entities) attached. Approves in one tap. No appointment happened.
7. **Loop closes:** card flips to resolved ("Dr Patel has slowed your plan — this is normal, and you're doing well. Kit arriving Tuesday") + FAL-generated 30-second personalised explainer video on why dose-holds work lands on WhatsApp in the same ElevenLabs voice.

**Pitch line:** "Half of GLP-1 patients quit in year one, mostly in weeks four to eight — taking their diabetes and blood-pressure gains with them. Sentinel watches all three conditions at once, catches the fade and the surge before either becomes a crisis, and closes the loop with a clinician in one tap."

**Judging criteria mapping:**
- *User impact:* real chronic-care journey, adherence-first design, no-app-needed WhatsApp channel for low-tech patients.
- *Innovation:* on-device clinical NER/PHI (couldn't exist 2 yrs ago), MCP App rendering care UI inside assistants (spec is months old), generative daily surface, voice→structured-FHIR pipeline.
- *Feasibility:* every component is real OSS or a live API (OpenMed Apache-2.0, Skybridge MIT, Medplum, ElevenLabs, WhatsApp Cloud API, Runware, FAL). Human-in-the-loop gating = regulatory story.
- *Demo quality:* one continuous patient loop, three verifiable "wow" beats (empty network tab, in-Claude card, voice→structure).

---

## 2. Scope: CRITICAL vs GOOD-TO-HAVE

### P0 — CRITICAL (demo fails without these; build first, cut nothing)

| ID | Feature | Workstream |
|----|---------|-----------|
| P0-1 | eMed MCP server with 5 tools (schemas in §5.2), Skybridge, tunneled into Claude | A |
| P0-2 | Daily Card generative UI: renders from CardSpec JSON (§5.3) in 3 pre-scripted states (steady / warning / resolved) | B |
| P0-3 | Daily Card renders as MCP App view inside Claude conversation | A+B |
| P0-4 | Clinician review queue: list → detail (evidence chart) → Approve/Adjust → state propagates to Daily Card | B |
| P0-5 | On-device pipeline in browser (WebGPU): text in → OpenMed NER entity highlighting + PHI redaction → structured summary JSON out. Visible offline/network-silent proof | C |
| P0-6 | Multi-signal simulator (72h+ replayable traces: BP readings, CGM, weight log, dose confirmations, activity) + three detectors — BP morning-surge (hypertension), glucose trend (T2D), disengagement/missed-dose (GLP-1 cliff) — emitting SentinelEvent (§5.1) | C |
| P0-7 | WhatsApp outbound voice note (ElevenLabs TTS) triggered by SentinelEvent — pre-generated fallback audio committed to repo | D |
| P0-8 | Voice note inbound: audio → transcript (ElevenLabs STT or Whisper) → feeds P0-5 pipeline | D |
| P0-9 | Synthetic patient record (Sarah) seeded in Medplum sandbox OR static FHIR JSON fixture (fallback) | A |
| P0-10 | Demo runbook: one command boots everything; every live beat has a recorded-video fallback | E (all) |

### P1 — HIGH VALUE (build if P0 done by ~Sat 06:00; each adds a demo beat)

| ID | Feature | Workstream |
|----|---------|-----------|
| P1-1 | FAL personalised explainer video (ONE pre-scripted generation, delivered via WhatsApp) | D |
| P1-2 | Live LLM generation of CardSpec via Runware inference (vs the 3 canned states) | B |
| P1-3 | Conversational WhatsApp agent (multi-turn, ElevenLabs Agents) instead of one-shot notes | D |
| P1-4 | Second MCP client shown working (ChatGPT dev-mode or VS Code) — "write once run everywhere" beat | A |
| P1-5 | Consent & audit trail view (every MCP tool call logged, shown in clinician UI) | B |
| P1-6 | PWA install + phone demo of the on-device pipeline (same code, mobile silicon) | C |

### P2 — GOOD-TO-HAVE (only if idle; never at the cost of demo rehearsal)

| ID | Feature |
|----|---------|
| P2-1 | Multilingual demo beat (OpenMed PII supports 17 languages — one Spanish voice note) |
| P2-2 | BP + weight streams alongside CGM |
| P2-3 | Longevity/biomarker panel view (Superpower-style score) on the Daily Card |
| P2-4 | Local generative narration via WebLLM (small model summarises the anomaly on-device) |
| P2-5 | NHS Single Patient Record mock connector (stub tool returning GP-record extract) |

**Explicit non-goals (do NOT build):** native iOS/Android app; real device integrations; real patient data; auth beyond a hardcoded demo token; standalone patient app separate from the MCP App surface; any real prescribing claim (everything is "draft for clinician review").

---

## 3. Technical architecture

### 3.1 System overview

```
┌──────────────────────── PATIENT DEVICE (browser, WebGPU) ────────────────────┐
│  sentinel-web (Vite + React PWA)                                             │
│  ├─ signal-simulator.ts   replays BP, CGM, weight, dose-log, activity traces │
│  ├─ detectors/            bp-surge.ts | glucose-trend.ts | disengagement.ts  │
│  ├─ openmed-pipeline.ts   Transformers.js ONNX: NER + PII redaction          │
│  │     models: OpenMed DiseaseDetect / PharmaDetect + OpenMed PII (~40MB)    │
│  └─ emits: SentinelEvent (de-identified) ──────────► POST /api/events        │
└──────────────────────────────────────────────────────────────────────────────┘
                                   │ summaries only, never raw stream
                                   ▼
┌──────────────────────── CLOUD (single Node monorepo, one deploy) ────────────┐
│  sentinel-server (Skybridge app = MCP server + views + REST)                 │
│  ├─ MCP tools (§5.2): get_care_plan, interpret_biomarkers,                   │
│  │     order_test_kit, request_titration, escalate_to_clinician              │
│  ├─ MCP App views: <DailyCard/> <EvidenceChart/> (render in Claude/ChatGPT)  │
│  ├─ REST: /api/events /api/queue /api/card/:patientId /api/whatsapp/webhook  │
│  ├─ card-engine.ts: state machine + (P1) Runware LLM → CardSpec JSON         │
│  ├─ queue-store.ts: in-memory + JSON file persistence (no DB — hackathon)    │
│  └─ integrations/: medplum.ts | elevenlabs.ts | whatsapp.ts | fal.ts |       │
│        runware.ts                                                            │
│  clinician-web: route inside same app (/clinic) — review queue UI            │
└──────────────────────────────────────────────────────────────────────────────┘
        ▲                          ▲                            │
        │ MCP (tunnel)             │ FHIR R4                    │ Cloud API
┌───────┴────────┐        ┌────────┴────────┐          ┌────────▼─────────┐
│ Claude / GPT / │        │ Medplum sandbox │          │ WhatsApp Business│
│ any MCP client │        │ (Synthea: Sarah)│          │ + ElevenLabs +   │
└────────────────┘        └─────────────────┘          │ FAL + Runware    │
                                                       └──────────────────┘
```

### 3.2 Stack decisions (locked — do not relitigate during the hack)

- **Monorepo:** pnpm workspaces. Packages: `packages/shared-types` (the §5 contracts — build FIRST), `apps/sentinel-server` (Skybridge), `apps/sentinel-web` (patient device sim), `apps/clinician-web` may live as a route group inside sentinel-server's views to reduce deploys.
- **MCP layer:** Skybridge (`npm create skybridge@latest`). Use its dev tunnel to register the server in Claude (Settings → Connectors → add remote MCP). Start from the `generative-ui` example (json-render + 36 shadcn/ui components) and the `everything` example for hook patterns. Install the agent skill in Devin's environment: `npx skills add alpic-ai/skybridge -s skybridge`.
- **On-device AI:** OpenMed models via Transformers.js (ONNX/WebGPU export path per OpenMed docs). Target models: `OpenMed-NER-DiseaseDetect-*` (small variant), `OpenMed-NER-PharmaDetect-*` (small variant), OpenMed PII English (~40MB). Pre-download weights at build time and serve locally so the demo works offline. FALLBACK if WebGPU misbehaves on the demo laptop: run the same models via `openmed` Python (`pip install openmed`) behind a localhost FastAPI on the SAME machine — still truthfully "on-device", still network-tab-silent to the internet.
- **FHIR:** Medplum free sandbox; seed Sarah with a trimmed Synthea T2D bundle. FALLBACK: `fixtures/sarah.fhir.json` static bundle; `medplum.ts` reads env var `USE_FIXTURE=1`.
- **Voice/WhatsApp:** ElevenLabs TTS (single cloned/selected "eMed voice", voice ID in env) + WhatsApp Business Cloud API (Meta test number, 5 recipient allow-list — REGISTER THIS FRIDAY 19:15, it needs Meta app review of exactly nothing but setup takes 30–45 min). STT: ElevenLabs Scribe or OpenAI Whisper API. FALLBACK: pre-generated MP3s committed to `fixtures/audio/`, and a "WhatsApp simulator" pane in the web app that mirrors the same messages if Meta sandbox flakes on stage.
- **Inference:** Runware for CardSpec generation and summary drafting (OpenAI-compatible endpoint; model per Runware catalogue). FALLBACK: canned CardSpecs (which are P0 anyway — Runware is the P1 upgrade).
- **Video:** FAL (any current fast video model + ElevenLabs audio track muxed via ffmpeg, or FAL's talking-avatar pipeline). ONE generation, done Saturday morning, file committed as fallback.
- **Hosting:** everything runs on the demo laptop via `pnpm dev:all`; Skybridge tunnel provides the public MCP URL. Optional: deploy sentinel-server to Alpic/Railway as backup URL.

### 3.3 Data flow rules (these ARE the privacy architecture — enforce in code review)

1. Raw CGM/vitals stream exists ONLY in `sentinel-web` browser memory. It is never POSTed.
2. Free text (voice transcripts, patient notes) passes through `openmed-pipeline.ts` BEFORE any network call. The POST body contains: redacted text, extracted entities, event metadata. Assert in a unit test: payload contains no strings matching the PII fixtures.
3. Patient identity is a token (`patient_ref: "pat_sarah_001"`). Re-identification happens only inside clinician-web at render time.
4. Every MCP tool call is appended to `audit.log.json` with timestamp, tool, caller, input hash. Surface in P1-5.
5. All clinical ACTIONS (`order_test_kit`, `request_titration`) return `status: "pending_clinician_review"` — nothing executes without queue approval. This invariant is the regulatory answer; never demo an auto-executed action.

---

## 4. Workstreams for parallel agents

**Run 5 Devin/agent sessions in parallel. Session 0 (30 min, blocking) then A–D concurrently, E continuous.**

### Session 0 — Contracts & scaffold (FIRST, ~30–45 min, blocks everything)
Create the monorepo, `packages/shared-types` with ALL types from §5 verbatim, ESLint/TS config, `fixtures/` (sarah.fhir.json — must include all three conditions + three medications; sarah-signals-9d.json — the five aligned series per Workstream C task 1; pii-test-strings.json; voice-note-transcript.txt — the exact Act 2 reply; four CardSpec JSON states: steady / attention / attention-in-claude / resolved), `.env.example` with every key named, and `pnpm dev:all` orchestration. Output: a repo where every other agent can `pnpm i && pnpm dev:<app>` against typed mocks.

### Workstream A — MCP server & FHIR (Agent A)
Deliverables: P0-1, P0-3 (server half), P0-9, P1-4.
Tasks in order:
1. `npm create skybridge@latest` inside `apps/sentinel-server`; wire the 5 tools from §5.2 returning fixture-backed data.
2. Implement `medplum.ts` (env-switchable to fixture). Seed Sarah.
3. Register tunnel URL in Claude as a connector; verify each tool fires from a conversation.
4. Wire tool results to render the `<DailyCard/>` view (component supplied by B — until then, render raw CardSpec JSON in a `<pre>`).
5. P1-4: verify in ChatGPT dev mode.
Definition of done: from a fresh Claude chat, "show me Sarah's day" renders the card view; "order a confirmatory kit" creates a queue item visible at /api/queue.

### Workstream B — Generative UI & clinician queue (Agent B)
Deliverables: P0-2, P0-3 (view half), P0-4, P1-2, P1-5.
Tasks in order:
1. Build the CardSpec renderer: a component registry (§5.3 block types) → shadcn/ui components, styled per §6 tokens. Storybook or a `/dev/cards` route showing all three canned states.
2. Package the renderer as a Skybridge view so A can mount it (single shared package `packages/card-ui`).
3. Clinician queue at `/clinic`: inbox list → detail with `<EvidenceChart/>` — a stacked three-lane timeline (BP mornings lane, glucose lane, weight/adherence lane) sharing one time axis, with event annotations pinned across lanes; this single component IS the "fused evidence" claim, so the Act 1–2–3 signals must be visibly aligned in time → Approve / Adjust with note → PATCH /api/queue/:id → card state flips to "resolved" variant. Support composite QueueItems (one approval covering titration-hold + kit + BP focus).
4. P1-2: `card-engine.ts` prompt → Runware → validate against CardSpec zod schema → fall back to canned state on any validation failure (NEVER render unvalidated LLM JSON).
Definition of done: approve in /clinic and watch the Daily Card (web AND in-Claude view) change on next refresh.

### Workstream C — On-device intelligence (Agent C)
Deliverables: P0-5, P0-6, P1-6, (P2-4 if idle).
Tasks in order:
1. `signal-simulator.ts`: replay `fixtures/sarah-signals-9d.json` — ONE fixture file containing five aligned series over 9 days: (a) BP twice daily, with morning readings drifting 138/88 → 152/96 over the final 3 mornings; (b) CGM at 5-min intervals with mild dawn elevation nights 7–8 and TIR ~68%; (c) daily weight, plateauing then STOPPING at day 5 (missing entries are the signal); (d) dose-confirmation log with week-5 Wednesday unconfirmed; (e) daily step counts dropping ~40% in the final 4 days. Speed control (1x/60x/instant) + a "jump to day 9" button for the demo.
2. `detectors/` — three pure, unit-tested modules, each mapped to one condition/one act of the demo:
   - `bp-surge.ts` (hypertension, Act 1): ≥3 consecutive morning readings ≥ 150 systolic OR 10% rise over 5-day morning baseline → `kind: "bp_pattern"`, severity "attention".
   - `glucose-trend.ts` (T2D, Act 3): dawn-slope rule + TIR delta rule → `kind: "glucose_pattern"`; feeds `interpret_biomarkers` chart data.
   - `disengagement.ts` (GLP-1 cliff, Act 2): missed-dose rule (confirmation window +24h passed), engagement-fade rule (no weight log ≥ 72h AND activity down ≥ 30%), side-effect-severity rule (SYMPTOM entities from voice pipeline graded mild/moderate/severe) → `kind: "disengagement_pattern"` | `"side_effect"` | `"adherence_gap"`.
   Detectors correlate: if `bp_pattern` and a headache-class SYMPTOM entity co-occur within 24h, the emitted event notes the correlation (this powers the Act 2→3 narrative thread).
3. `openmed-pipeline.ts`: load ONNX models via Transformers.js WebGPU; `analyze(text) → {entities[], redactedText, summary}`. Ship a visual: input textarea → live entity highlight chips (drug=purple, symptom=coral, PII=struck-through) → output JSON panel. THIS PANEL IS DEMO BEAT 3 — make it beautiful per §6.
4. Offline proof affordance: an "airplane mode" toggle that disables fetch app-wide and a status pill "0 bytes left this device".
5. P1-6: PWA manifest + service worker caching model weights.
Definition of done: with network disabled, (a) "jump to day 9" fires all three detectors — bp_pattern, glucose_pattern, disengagement_pattern — visible as typed events in a local event log; (b) pasting/dictating Sarah's voice-note text produces highlighted entities + redacted structured JSON with the headache↔BP correlation noted; re-enabling network POSTs only the de-identified SentinelEvents.

### Workstream D — Voice, WhatsApp & media (Agent D)
Deliverables: P0-7, P0-8, P1-1, P1-3.
Tasks in order:
1. FRIDAY 19:15: Meta developer app + WhatsApp test number + webhook verify; ElevenLabs key + pick the eMed voice; record team phones on allow-list.
2. `elevenlabs.ts`: `speak(text) → mp3 buffer`; generate + commit the two scripted notes (morning nudge, resolution message) as fallbacks.
3. `whatsapp.ts`: send audio message; webhook receiver → download inbound voice note → STT → forward transcript to C's pipeline endpoint → resulting summary posts to /api/events.
4. P1-1: FAL explainer — script template filled from Sarah's data, one render Saturday AM, deliver via WhatsApp video message; commit output file.
5. P1-3: ElevenLabs Agents conversational flow with a system prompt built from Sarah's CarePlan (read via A's REST).
Definition of done: SentinelEvent fired in C's browser → within 30s a voice note arrives on a team phone; replying with a voice note produces a structured summary in the clinician queue.

### Workstream E — Integration, demo & pitch (Agent E / human lead)
Continuous. Owns: the golden-path script, `pnpm demo` command that seeds + boots + opens the four windows (patient web, Claude, /clinic, WhatsApp on phone-mirror), recorded video fallback for EVERY beat (record Saturday 10:00 whatever state exists), the 3-slide deck (problem/architecture/moat — architecture slide is §3.1 redrawn), and rehearsal at 12:00 and 13:30. Hard rule: feature freeze Sat 12:00; only demo-path bug fixes after.

**Timeline guardrails:** Fri 19:00–19:45 Session 0 + API registrations. Fri 23:00 checkpoint: A has tools firing in Claude, B has canned cards rendering, C has simulator+detector, D has outbound voice note. Sat 06:00: P0 integration complete → green-light P1s. Sat 12:00: freeze. Sat 13:30: full dress rehearsal twice. 15:00: submit.

---

## 5. Interface contracts (build these types verbatim in `packages/shared-types`)

### 5.1 SentinelEvent (device → cloud)
```ts
type SentinelEvent = {
  id: string;                      // evt_ulid
  patient_ref: string;             // opaque token, e.g. "pat_sarah_001"
  created_at: string;              // ISO8601
  source: "bp_detector" | "glucose_detector" | "disengagement_detector" | "voice_note" | "manual_checkin";
  severity: "info" | "attention" | "urgent";   // urgent never auto-messages; flags queue
  condition: "hypertension" | "t2d" | "glp1_program";   // which demo act this belongs to
  kind: "bp_pattern" | "glucose_pattern" | "disengagement_pattern" | "side_effect"
      | "symptom_report" | "adherence_gap" | "measurement";
  summary: string;                 // de-identified, human-readable, <= 280 chars
  entities: Entity[];              // from OpenMed NER
  correlated_event_ids?: string[]; // e.g. bp_pattern <-> headache symptom (Act 2→3 thread)
  metrics?: {                      // aggregates ONLY — never raw series
    fasting_glucose_mmol?: number[];
    time_in_range_pct?: number;
    bp_mornings?: { systolic: number; diastolic: number }[];  // last N morning readings
    weight_kg_delta_program?: number;                          // e.g. -4.2
    days_since_last_log?: number;
    dose_confirmed?: boolean;
    trend: "rising" | "stable" | "falling";
    window_hours: number;
  };
  redaction: { pii_types_removed: string[]; bytes_left_device: 0 };  // the proof field
};

type Entity = {
  text: string;
  label: "DISEASE" | "DRUG" | "SYMPTOM" | "ANATOMY" | "MEASUREMENT";
  score: number;                   // 0..1
  span: [number, number];
};
```

### 5.2 MCP tools (Skybridge tool definitions; zod schemas; all reads fixture/Medplum-backed)

```ts
// 1. get_care_plan — READ
input:  { patient_ref: string }
output: { program: "glp1_weight"; week: number;
          conditions: ("obesity" | "t2d" | "hypertension")[];   // Sarah: all three
          medications: { name: string; dose: string; schedule: string; for: string }[];
          // Sarah: Mounjaro 5mg weekly (obesity+t2d), metformin (t2d), ramipril 5mg (hypertension)
          goals: string[]; adherence_pct: number; care_team: {name: string; role: string}[] }

// 2. interpret_biomarkers — READ + reasoning (cross-condition — this is the Act 3 star)
input:  { patient_ref: string; window_hours?: number;      // default 72
          focus?: "glucose" | "bp" | "weight" | "all" }    // default "all"
output: { headline: string;                                // plain-language, B1 reading level
          detail: string;                                  // MUST connect conditions when relevant
          flags: SentinelEvent["kind"][];
          charts: { metric: "glucose_mmol" | "bp_systolic" | "weight_kg";
                    points: { t: string; v: number }[] }[]; // downsampled for EvidenceChart
          confidence: "clear" | "suggestive" | "insufficient_data" }

// 3. order_test_kit — ACTION (gated)
input:  { patient_ref: string; kit_type: "hba1c" | "lipid" | "metabolic_panel" | "bp_monitoring_7d"; reason: string }
output: { request_id: string; status: "pending_clinician_review"; eta_if_approved: string }

// 4. request_titration — ACTION (gated)
input:  { patient_ref: string; direction: "hold" | "decrease" | "increase";
          rationale: string; evidence_event_ids: string[] }
output: { request_id: string; status: "pending_clinician_review";
          current_dose: string; proposed: string }

// 5. escalate_to_clinician — ACTION (gated, always allowed)
input:  { patient_ref: string; message: string; attach_events: string[]; urgency: "routine" | "soon" | "urgent" }
output: { request_id: string; status: "queued"; expected_response: "within 24h" | "within 4h" }
```
Every ACTION tool: (a) appends to audit log, (b) creates a `QueueItem`, (c) NEVER returns success/executed.

### 5.3 CardSpec (the generative UI contract — server → all surfaces)
```ts
type CardSpec = {
  card_id: string;
  patient_ref: string;
  generated_at: string;
  mood: "steady" | "attention" | "celebrate" | "resolved";   // drives §6 accent usage
  greeting: string;                                          // one sentence, warm, specific
  blocks: CardBlock[];                                       // ordered; renderer is exhaustive
};

type CardBlock =
  | { type: "trend";     title: string; metric: string; unit: string;
      points: {t: string; v: number}[]; annotation?: string; direction: "up"|"down"|"flat" }
  | { type: "action";    id: string; label: string; sublabel?: string;
      style: "primary" | "quiet"; mcp_tool?: string; payload?: Record<string, unknown> }
  | { type: "guidance";  title: string; body: string; source: "care_plan" | "clinician" | "sentinel" }
  | { type: "checkin";   question: string; options: string[]; free_voice: boolean }
  | { type: "status";    label: string; state: "pending" | "approved" | "arriving" | "done";
      detail?: string }
  | { type: "celebrate"; headline: string; body: string };
```
Rules for generation (encode in the Runware system prompt AND the zod validator): max 5 blocks; exactly one `primary` action; `attention` mood must include one `trend` + one `action`; reading level ≤ B1; never alarmist language ("nothing urgent" pattern); no medical jargon without a plain-language gloss.

### 5.4 QueueItem (server ↔ clinician UI)
```ts
type QueueItem = {
  id: string; created_at: string; patient_ref: string; patient_display: string; // re-identified here only
  origin: "mcp_tool" | "sentinel_event" | "whatsapp";
  request: { tool: string; input: Record<string, unknown> };
  evidence: { events: SentinelEvent[];
              charts: { metric: "glucose_mmol" | "bp_systolic" | "weight_kg";
                        points: {t: string; v: number}[] }[] };
  // composite items allowed: ONE queue item may bundle titration-hold + kit order + BP focus (the Act 3 approval)
  draft_summary: string;            // what the agent proposes, 2–3 sentences
  status: "pending" | "approved" | "adjusted" | "declined";
  clinician_note?: string;
  resolved_at?: string;
};
```

---

## 6. Design plan — "eMed clinical calm"

### 6.1 Design intent
eMed's brand promise is compassionate, clinically supervised care — "empathetic AI," weekly check-ins, medication managed by real clinicians. The interface must read as **medical-grade calm**: nothing gamified, nothing alarmist, nothing that looks like a fitness app. The patient with a chronic condition opens this every day for years; the design's job is to lower heart rate, not raise engagement metrics.

**IMPORTANT — brand fidelity note for the build agent:** exact eMed brand hex values and type licenses are proprietary; the tokens below are a placeholder system designed to sit comfortably next to emed.com's current look (deep clinical navy, white space, restrained accent). Structure ALL styling through the CSS variables below so the team can swap in official brand values in one file (`packages/card-ui/tokens.css`) if eMed supplies them at the event. Do not hardcode colors anywhere else.

### 6.2 Token system
```css
:root {
  /* color — "night-shift ward": deep navy base, clinical white, one warm human accent */
  --em-ink:        #0E1B2C;   /* primary text, deep clinical navy */
  --em-paper:      #FAFBFC;   /* app background, near-white cool */
  --em-surface:    #FFFFFF;   /* cards */
  --em-line:       #E3E8EF;   /* hairline borders */
  --em-primary:    #123C63;   /* actions, links — trust navy */
  --em-accent:     #E8734A;   /* THE one warm accent: attention states, live indicators */
  --em-positive:   #1D7A5F;   /* in-range, approved, celebrate */
  --em-muted:      #5B6B7C;   /* secondary text */
  /* semantic aliases used by CardSpec moods */
  --mood-steady:   var(--em-primary);
  --mood-attention:var(--em-accent);
  --mood-celebrate:var(--em-positive);

  /* type */
  --font-display: "Fraunces", Georgia, serif;        /* greetings + clinician names only — the humane voice */
  --font-body:    "Inter", system-ui, sans-serif;     /* everything else */
  --font-data:    "IBM Plex Mono", monospace;         /* readings, doses, timestamps */

  --radius: 14px;  --radius-pill: 999px;
  --shadow: 0 1px 2px rgb(14 27 44 / 0.06);          /* one shadow, whisper-quiet */
  --space: 8px;                                       /* 8pt grid throughout */
}
```
Type scale: greeting 24/32 display; block titles 15/22 body semibold; body 15/24; data values 22/28 mono; captions 12.5/18 muted. Two weights per family max.

### 6.3 The signature element
**The "quiet pulse" privacy pill.** A persistent pill in the patient surface header: a small dot + `0 bytes left this device` in mono type. When the local model runs, the dot pulses gently in `--em-positive`; when a de-identified summary IS sent (consented), the pill flips for 3 seconds to `Summary shared — identifiers removed` with the count of PII types stripped. This single component carries the entire privacy thesis, appears in every screenshot, and is the thing judges remember. Spend polish time here.

### 6.4 Surface-by-surface direction

**Daily Card (patient, web + in-Claude MCP view).** One column, max-width 420px (must look native inside a chat pane). Order: greeting (display face, mood-neutral ink — color never carries alarm; words do) → blocks per CardSpec. Trend block: sparkline-weight line chart, no gridlines, in-range band as a 6% opacity `--em-positive` region, annotation as a small mono label — no red anywhere; attention uses `--em-accent` (warm, not danger-red). Primary action: full-width pill button, `--em-primary`, one per card by contract. `mood="celebrate"`: confetti is BANNED; instead the greeting sets in the display italic and the positive tick animates once (300ms, respects reduced-motion).

**Entity pipeline panel (demo beat 3).** Dark inverse panel (`--em-ink` background — the ONE dark surface, signalling "inside the machine"): left = transcript with live entity chips (drug: purple 200 bg / symptom: coral 200 bg / PII: struck-through with `[REDACTED:TYPE]` mono replacement), right = the emitted JSON, syntax-lit, with the redaction proof line highlighted. Chips animate in as the model streams — this is choreography for the stage, 150ms stagger.

**Clinician queue.** Dense, calm, tabular — designed for someone reviewing 40 of these between consultations. Row: patient, request type icon, severity dot, draft summary (2 lines clamped), age. Detail: evidence chart LARGE at top (this is what the clinician actually reads), agent draft in a quoted block ("Sentinel suggests…" — always attributed, never impersonating the clinician), Approve = `--em-primary`, Adjust opens a note field, Decline is a quiet text button. Approved state stamps clinician name + time in mono.

**WhatsApp (no UI to build — script + voice ARE the design).** Voice direction for ElevenLabs: warm, unhurried, UK register, ~145 wpm, no medical jargon, always: observation → reassurance → one concrete action → open door ("just send me a voice note back"). Message copy lives in `fixtures/scripts.md` and is part of the reviewed deliverable — write it like eMed's best nurse, not like a bot.

### 6.5 Accessibility & quality floor
WCAG AA contrast on every pair above (verified: ink/paper 14.9:1, muted/paper 5.6:1, white/primary 8.7:1). Focus rings visible (2px `--em-accent` offset 2px). All charts get text equivalents (the `annotation`/`headline` fields double as aria-labels). `prefers-reduced-motion` kills the pulse and stagger. Touch targets ≥ 44px. Reading level of all patient-facing copy ≤ B1 (encode in the generation prompt; spot-check with Hemingway).

---

## 7. Environment & keys checklist (do Friday 19:00–19:45)

```
# .env.example
MEDPLUM_CLIENT_ID= / MEDPLUM_CLIENT_SECRET=        # or USE_FIXTURE=1
ELEVENLABS_API_KEY= / ELEVENLABS_VOICE_ID=
WHATSAPP_TOKEN= / WHATSAPP_PHONE_ID= / WHATSAPP_VERIFY_TOKEN=
RUNWARE_API_KEY=
FAL_KEY=
SKYBRIDGE_TUNNEL=                                   # from skybridge dev
DEMO_PATIENT_REF=pat_sarah_001
```
Registrations Friday night, in parallel with Session 0: Meta WhatsApp test app (longest lead time), ElevenLabs voice selection, Medplum project, Runware + FAL keys, Claude connector added from tunnel URL. Pre-download OpenMed ONNX weights into the repo LFS/cache the moment Session 0 lands.

## 8. Risk register (top 5, with the fallback already specified above)

1. **WebGPU fails on demo laptop** → localhost Python OpenMed service (§3.2). Test BOTH paths Friday night.
2. **Meta WhatsApp sandbox flakes on stage** → in-app WhatsApp simulator pane + pre-recorded phone screen capture.
3. **Claude connector/tunnel drops live** → backup deployed URL on Alpic/Railway + recorded video of beat 4.
4. **LLM CardSpec invalid** → zod-gate with silent fallback to canned state (P0 states are always the safety net).
5. **Scope creep past freeze** → E owns the clock; P1s require all-P0-green; nothing merges after Sat 12:00 except demo-path fixes.
