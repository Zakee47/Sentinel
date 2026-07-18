# eMed Sentinel — Demo Runbook

The golden-path operator checklist for the live demo. One continuous patient
(**Sarah, 52 — metabolic syndrome**), three acts, three architecture layers,
~5 minutes. Every beat has a fallback (PRD §8 risk register).

> **Rule:** color never carries alarm — words do. Stay calm, unhurried, UK
> nurse register. If any live beat wobbles, cut to its recorded fallback
> (see `scripts/record-fallbacks.md`) without apology and keep the story moving.

---

## 0. Boot (single command)

```bash
pnpm install       # fresh clone only
pnpm demo          # seeds card state, boots server :3001 + web :5173, health-checks
pnpm demo --open   # …and opens the demo windows in your browser
```

`pnpm demo` prints the four demo windows:

| # | Window | URL | Used in |
|---|--------|-----|---------|
| 1 | Patient web (device sim) | http://localhost:5173 | Acts 1 & 2 |
| 2 | Clinician queue | http://localhost:5173/clinic | Act 3 |
| 3 | WhatsApp simulator | http://localhost:5173/whatsapp (override: `WHATSAPP_SIM_URL`) | Act 2 |
| 4 | MCP registration (Claude) | `$SKYBRIDGE_TUNNEL` | Act 3 |

The script waits on `GET /api/health` before seeding and never hard-fails: if an
app isn't up it prints a warning and lists whatever booted. `Ctrl-C` stops
everything.

---

## Pre-demo checklist (T-15 min)

Run this **before** the audience is watching.

- [ ] **Fresh boot works:** `pnpm install && pnpm demo` from a clean clone; all
      four windows print; `curl localhost:3001/api/health` → `{"ok":true}`.
- [ ] **Card resets to `steady`:** demo boot seeds it; confirm the patient card
      opens on the calm greeting, not a stale `attention`/`resolved` state.
      (Reset manually: `curl -XPOST localhost:3001/api/card/state -H 'content-type: application/json' -d '{"state":"steady"}'`)
- [ ] **Keys present (or fixture mode on):** `.env` exists.
      `USE_FIXTURE=1`, `MOCK_TTS=1` are the safe defaults — **the demo must run
      with zero external keys.** Only unset them if the live APIs are confirmed
      working in rehearsal.
      - ElevenLabs (`ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`) — else pre-recorded MP3s in `fixtures/audio/`.
      - WhatsApp (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_VERIFY_TOKEN`) — else the in-app simulator pane.
      - Medplum (`MEDPLUM_CLIENT_ID/SECRET`) — else `fixtures/sarah.fhir.json` (`USE_FIXTURE=1`).
      - Runware (`RUNWARE_API_KEY`) — else canned CardSpecs (the P0 states).
      - FAL (`FAL_KEY`) — else the committed explainer video file.
- [ ] **On-device models prefetched:** open the patient web once so the OpenMed
      ONNX weights are cached; WebGPU initialises (watch for the entity panel
      loading). Fallback if WebGPU misbehaves: localhost Python OpenMed service
      (PRD §3.2) — have it running on the same machine.
- [ ] **MCP connector live:** `skybridge dev` tunnel URL added in
      Claude → Settings → Connectors; open a fresh Claude chat and confirm the 5
      tools are listed. Backup: deployed URL (Alpic/Railway) + recorded video of Act 3.
- [ ] **Phones on allow-list:** if using the live WhatsApp sandbox, the demo
      phone number is on the Meta 5-recipient allow-list. Otherwise use the
      simulator pane + recorded phone capture.
- [ ] **Network tab ready:** browser DevTools → Network open and cleared on the
      patient web (Act 1 shows it stays empty).
- [ ] **Recorded fallbacks to hand:** every beat's video queued and timestamped
      (`scripts/record-fallbacks.md`).

---

## Act 1 — Hypertension: the missed critical signal (Layer 1, on-device)

**Window:** Patient web (http://localhost:5173), DevTools **Network** panel open and empty.

| Beat | Operator action | Expected result | Fallback |
|------|-----------------|-----------------|----------|
| 1.1 | Say the line: *"Sarah's home BP has been creeping up in the mornings — individually dismissible, collectively significant."* | — | — |
| 1.2 | Set simulator speed to **60×** (or click **Jump to day 9**). | Signal simulator replays 9 days of BP/CGM/weight/dose/activity; morning BP drifts 138/88 → 152/96. | If sim stalls, click **Jump to day 9** (instant); if that fails, play recorded sim clip. |
| 1.3 | Point at the **Network tab** — it is EMPTY. | Nothing has left the device. Quiet-pulse pill reads **"0 bytes left this device"**, dot pulsing green. | Recorded screen capture of the empty network tab. |
| 1.4 | Let the **bp-surge detector** fire (3 consecutive mornings ≥150 systolic). | A `bp_pattern` event appears in the local event log, `severity: "attention"`, `condition: "hypertension"`. | Recorded clip of the detector firing; or manually trigger via the sim's day-9 jump. |
| 1.5 | On confirmation, a de-identified summary is sent. | Pill flips 3s to **"Summary shared — identifiers removed"** with count of PII types; `POST /api/events` carries only redacted summary + entities + metrics (no raw stream). | Recorded clip; verify with `curl localhost:3001/api/events`. |

**Wow beat:** the empty network tab. Linger on it.

---

## Act 2 — GLP-1 titration cliff: the adherence save (Layer 2, voice + generative UI)

**Windows:** Patient web + WhatsApp simulator (http://localhost:5173/whatsapp).

| Beat | Operator action | Expected result | Fallback |
|------|-----------------|-----------------|----------|
| 2.1 | Note the second signal: the **disengagement detector** also fired (Wed dose window unconfirmed, no weight log ≥72h, activity down ~40%). | `disengagement_pattern` event in the log; correlated with the BP flag (headache↔BP thread noted). | Recorded event-log clip. |
| 2.2 | Show the **WhatsApp voice note** arriving (simulator pane). | One warm note covering both signals — the "week five is the hardest week" script (`fixtures/scripts.md`, morning nudge). Plays in the eMed voice. | Committed MP3 in `fixtures/audio/`; play it directly if TTS/live WhatsApp is down (`MOCK_TTS=1` is default). |
| 2.3 | Switch to the patient **Daily Card** — it has morphed. | Leads with the **−4.2 kg / 5-week** weight trend (the reason to stay), BP status chip, "dose with evening meal" guidance, one primary action **"Ask my care team about slowing the dose."** (`mood: "attention"`). | `curl -XPOST localhost:3001/api/card/state -d '{"state":"attention"}'` to force it; or recorded clip. |
| 2.4 | Play Sarah's **reply voice note** (queasy / nearly skipped jab / thumpy head). | Entity pipeline panel (dark surface) lights up live: *queasy* [SYMPTOM], *pen/jab* [DRUG], *head thumpy* [SYMPTOM ↔ BP], PHI struck-through → structured side-effect + symptom JSON emitted. | Paste the text from `fixtures/voice-note-transcript.txt` into the panel textarea (no audio needed); or recorded clip. |

**Wow beat:** voice → highlighted entities → redacted structured JSON, live on stage.

---

## Act 3 — Type 2 diabetes: complex data → simple advice, no appointment (Layer 3, MCP)

**Windows:** Claude (MCP connector) + Clinician queue (http://localhost:5173/clinic).

| Beat | Operator action | Expected result | Fallback |
|------|-----------------|-----------------|----------|
| 3.1 | In Claude: *"should I stop taking Mounjaro? the nausea is horrible and my sugar readings look weird"* | Claude calls the eMed MCP App → `interpret_biomarkers` fuses 72h glucose (mild dawn elevation, TIR 68%) with the side-effect report. | Backup deployed MCP URL; if the connector drops, play the recorded Act-3 video. |
| 3.2 | Watch the **Daily Card render natively inside Claude**. | Plain-language read: staying on tirzepatide protects glucose **and** the BP gain — the answer is *slower, not stopped*. Card renders as an MCP App view (not a text dump). | Recorded in-Claude card clip. |
| 3.3 | Sarah taps **"Ask my care team."** | An `escalate`/`request_titration` tool fires → creates a `QueueItem` (`status: pending_clinician_review`), appended to `audit.log.json`. **Never** returns "executed". | Verify with `curl localhost:3001/api/queue`; recorded clip. |
| 3.4 | Switch to **/clinic**. Dr Patel opens the review inbox. | ONE composite item: hold at 5 mg +2 weeks + anti-nausea guidance + 7-day BP monitoring + HbA1c kit — with the **fused evidence timeline** (BP mornings, glucose trace, dose gap, voice entities) aligned on one axis. | Recorded /clinic clip; or seed a queue item via fixtures. |
| 3.5 | Click **Approve** (one tap). | `PATCH /api/queue/:id` → `status: approved`, clinician name + time stamped. **No appointment happened.** | Recorded clip. |
| 3.6 | Refresh the Daily Card (web + in-Claude). | Card flips to **resolved**: "Dr Patel has slowed your plan — this is normal, and you're doing well. Kit arriving Tuesday." | Demo boot / `curl -XPOST …/api/card/state -d '{"state":"resolved"}'`; the approval auto-flips it in the stub server. |
| 3.7 | Show the **FAL explainer video** landing on WhatsApp (same eMed voice). | 30s personalised "why dose-holds work" video in the simulator pane. | Committed video file (P1-1) played directly. |

**Wow beat:** the care UI rendering *inside* Claude, and the one-tap clinician approval closing the loop.

---

## Close

Deliver the pitch line:

> *"Half of GLP-1 patients quit in year one, mostly in weeks four to eight —
> taking their diabetes and blood-pressure gains with them. Sentinel watches all
> three conditions at once, catches the fade and the surge before either becomes
> a crisis, and closes the loop with a clinician in one tap."*

---

## If everything breaks

1. `Ctrl-C`, then `pnpm demo` again (idempotent; re-seeds `steady`).
2. Still broken → run the **recorded full-loop video** (`scripts/record-fallbacks.md`)
   and narrate over it. The story is the product; the tech is the evidence.
3. Feature freeze is Sat 12:00 — after that, only demo-path bug fixes.
