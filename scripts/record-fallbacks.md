# Recording the video fallbacks

Every live demo beat needs a recorded fallback so a flaky tunnel, WebGPU, or
WhatsApp sandbox never stops the story (PRD §8 risk register; runbook beats in
`docs/runbook.md`). **Record Saturday 10:00 against whatever state exists** —
freeze is 12:00.

## Setup

- **Boot clean:** `pnpm install && pnpm demo --open` (seeds `steady`, opens all windows).
- **Screen recorder:** macOS QuickTime (`⇧⌘5`) or OBS; 1080p, 30fps, include
  system audio for the voice notes.
- **Browser:** one clean profile, zoom 100%, DevTools **Network** panel docked
  and cleared. Hide bookmarks/extensions.
- **Phone capture:** for WhatsApp, mirror the phone (QuickTime "Movie Recording"
  → iPhone as source, or scrcpy for Android). If using the in-app simulator pane
  instead, just record the browser tab.
- **Naming:** save clips as `fallback-<act><beat>-<slug>.mp4`, e.g.
  `fallback-1.3-empty-network-tab.mp4`. Keep them in a shared `recordings/`
  folder (git-ignored; do **not** commit large video into the repo — commit only
  the P0-7/P1-1 audio+video *assets* under `fixtures/`).

## Clips to capture (one per beat)

Record each beat individually **and** one uninterrupted full-loop take.

### Act 1 — on-device (hypertension)
- `1.2` Simulator at 60× / **Jump to day 9** replaying the 9-day traces.
- `1.3` **The empty Network tab** + "0 bytes left this device" pill (the money shot — hold 3s).
- `1.4` bp-surge detector firing → `bp_pattern` event in the local log.
- `1.5` Pill flips to "Summary shared — identifiers removed"; show `curl localhost:3001/api/events` payload (redacted only).

### Act 2 — voice + generative UI (GLP-1 cliff)
- `2.2` WhatsApp voice note arriving + playing (morning nudge, `fixtures/scripts.md`).
- `2.3` Daily Card morphed to `attention` (−4.2 kg trend, BP chip, primary action).
- `2.4` **Entity pipeline panel** live: transcript → highlighted entities → redacted structured JSON (the beat-3 wow; use `fixtures/voice-note-transcript.txt`).

### Act 3 — MCP bridge (T2D)
- `3.1–3.2` Claude call → `interpret_biomarkers` → **Daily Card rendering inside Claude**.
- `3.3` "Ask my care team" → queue item created (`pending_clinician_review`); show `curl localhost:3001/api/queue`.
- `3.4` /clinic composite item with the **fused evidence timeline** (three aligned lanes).
- `3.5–3.6` One-tap **Approve** → card flips to `resolved` (web + in-Claude).
- `3.7` FAL explainer video landing on WhatsApp in the eMed voice.

### Full loop
- One 5-minute uninterrupted take of the entire golden path — the ultimate fallback.

## Rehearsal checklist

- [ ] Each clip is trimmed, titled, and timestamped so the presenter can jump instantly.
- [ ] Full-loop take reviewed for audio levels and readable text at 1080p.
- [ ] Clips loaded on the presenting machine **locally** (no streaming dependency).
- [ ] Presenter has practised narrating over each fallback (see runbook "If everything breaks").
