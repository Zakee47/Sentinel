# eMed Sentinel — Pitch Outline (3 slides)

**Pitch line (open and close with it):**

> *"Half of GLP-1 patients quit in year one, mostly in weeks four to eight —
> taking their diabetes and blood-pressure gains with them. Sentinel watches all
> three conditions at once, catches the fade and the surge before either becomes
> a crisis, and closes the loop with a clinician in one tap."*

Deck runs ~90 seconds; the 5-minute live demo (`docs/runbook.md`) is the proof.

---

## Slide 1 — Problem

**Headline:** *Chronic care is a monitoring gap and an adherence cliff.*

- Chronic patients are monitored at home badly — critical signals (a morning BP
  surge, a glucose drift) are individually dismissible and collectively missed.
- GLP-1 programmes lose ~30–50% of patients in year one, concentrated in
  **weeks 4–8** as side effects peak — forfeiting the downstream glucose **and**
  blood-pressure gains.
- Assistants (ChatGPT Health, Copilot, Google Health Coach) can *interpret*
  health data but **cannot act** — no prescribing, no titration, no test dispatch.
- **Meet Sarah, 52:** obesity + T2D + hypertension, Mounjaro week 5 (just
  escalated 2.5→5 mg). One patient, three conditions, one continuous story.

*Speaker note:* land the human stakes — Sarah is about to quit in week five, and
nobody's watching all three conditions at once.

---

## Slide 2 — Architecture (three layers, one loop)

**Headline:** *Watch privately · coach humanely · act — gated by a clinician.*

```mermaid
flowchart TB
  subgraph DEVICE["PATIENT DEVICE — browser, WebGPU (nothing raw leaves)"]
    SIM["signal-simulator<br/>BP · CGM · weight · dose · activity"]
    DET["detectors<br/>bp-surge · glucose-trend · disengagement"]
    NER["openmed-pipeline<br/>NER + PII redaction (ONNX)"]
    SIM --> DET
    NER --> DET
    DET -->|"de-identified SentinelEvent only"| SERVER
  end

  subgraph CLOUD["CLOUD — single Node monorepo (Skybridge app)"]
    SERVER["sentinel-server<br/>REST · card-engine · queue-store · audit.log"]
    MCP["MCP tools (5)<br/>get_care_plan · interpret_biomarkers<br/>order_test_kit · request_titration · escalate"]
    CARD["MCP App views<br/>&lt;DailyCard/&gt; · &lt;EvidenceChart/&gt;"]
    CLINIC["/clinic — async review queue"]
    SERVER --- MCP
    SERVER --- CARD
    SERVER --- CLINIC
  end

  CLIENT["Claude / GPT<br/>any MCP client"] <-->|"MCP (tunnel)"| MCP
  FHIR["Medplum sandbox<br/>(Sarah, FHIR R4)"] <--> SERVER
  MSG["WhatsApp + ElevenLabs<br/>+ FAL + Runware"] <--> SERVER

  CLINIC -->|"Approve / Adjust"| CARD

  L1["Layer 1 — on-device Sentinel<br/>(Act 1: hypertension)"]:::note --- DEVICE
  L2["Layer 2 — voice + generative UI<br/>(Act 2: GLP-1 cliff)"]:::note --- MSG
  L3["Layer 3 — MCP bridge + queue<br/>(Act 3: T2D)"]:::note --- MCP

  classDef note fill:#FAFBFC,stroke:#E3E8EF,color:#5B6B7C;
```

Talking points:
- **Layer 1 (on-device):** raw vitals never leave the browser; only a
  de-identified summary is POSTed. The "0 bytes left this device" pill *is* the
  privacy thesis.
- **Layer 2 (voice + generative UI):** a WhatsApp voice note + a Daily Card that
  re-renders itself around today's signal — adherence coaching that feels human.
- **Layer 3 (MCP bridge):** eMed's tools render care UI *inside* any assistant,
  and **every clinical action is gated** by an async clinician queue —
  `pending_clinician_review`, never auto-executed. That gate is the regulatory story.

---

## Slide 3 — Moat

**Headline:** *eMed owns the action layer — Sentinel makes it agentic and everywhere.*

- **Only eMed can act:** real clinicians, at-home diagnostics logistics,
  prescribing, a 90% adherence engine (vs 40–60% industry). Assistants stop at
  interpretation; eMed executes — safely, human-in-the-loop.
- **Distribution via MCP:** "write once, run everywhere" — eMed inside every
  assistant (Claude, ChatGPT, VS Code) as the clinical actuator they can call.
- **Defensible tech:** on-device clinical NER/PII (couldn't exist 2 years ago),
  MCP App care UI (spec is months old), voice → structured-FHIR pipeline.
- **Regulatory-native:** nothing executes without a clinician tap; every tool
  call is audited. The gate is a feature, not a limitation.

*Close on the pitch line again.*
