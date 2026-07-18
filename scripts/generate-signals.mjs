// Generates fixtures/sarah-signals-9d.json — five aligned series over 9 days (PRD §4 Workstream C task 1).
// Deterministic (seeded PRNG) so the fixture is reproducible.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));

// Day 9 ends "this morning" relative to a fixed demo date.
const DAY0 = Date.parse("2026-07-09T00:00:00Z");
const DAYS = 9;
const iso = (ms) => new Date(ms).toISOString();
const at = (day, hour, min = 0) => DAY0 + ((day * 24 + hour) * 60 + min) * 60 * 1000;

// Mulberry32 seeded PRNG
let s = 0x5e17;
const rand = () => {
  s |= 0; s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const jitter = (amp) => (rand() * 2 - 1) * amp;
const round1 = (v) => Math.round(v * 10) / 10;

// (a) BP twice daily; morning readings drift 138/88 → 152/96 over final 3 mornings
const bp = [];
for (let d = 0; d < DAYS; d++) {
  let sys = 138, dia = 88;
  if (d >= 6) {
    const k = d - 5; // 1..3
    sys = 138 + k * 4.7; // → ~152
    dia = 88 + k * 2.7; // → ~96
  }
  bp.push({
    t: iso(at(d, 7, 30)),
    context: "morning",
    systolic: Math.round(sys + jitter(2)),
    diastolic: Math.round(dia + jitter(1.5)),
    heart_rate: Math.round(68 + (d >= 6 ? (d - 5) * 2 : 0) + jitter(2)),
  });
  bp.push({
    t: iso(at(d, 20, 0)),
    context: "evening",
    systolic: Math.round(134 + jitter(3)),
    diastolic: Math.round(84 + jitter(2)),
    heart_rate: Math.round(72 + jitter(3)),
  });
}
// Ensure final 3 mornings are unambiguously ≥ 150/95
for (const r of bp.filter((r) => r.context === "morning").slice(-3)) {
  r.systolic = Math.max(r.systolic, 150);
  r.diastolic = Math.max(r.diastolic, 95);
}

// (b) CGM at 5-min intervals; mild dawn elevation nights 7–8; TIR ~68%
const cgm = [];
for (let d = 0; d < DAYS; d++) {
  for (let m = 0; m < 24 * 60; m += 5) {
    const hour = m / 60;
    let v = 7.2; // baseline mmol/L
    // meals
    for (const [mealH, amp] of [[8, 2.6], [13, 2.2], [19, 2.9]]) {
      const dt = hour - mealH;
      if (dt > 0 && dt < 3) v += amp * Math.exp(-((dt - 0.9) ** 2) / 0.5);
    }
    // overnight dip
    if (hour < 6) v -= 0.9;
    // dawn phenomenon nights 7–8 (days index 7,8): rise from 04:00–08:00
    if (d >= 7 && hour >= 4 && hour <= 8) v += 1.4 * ((hour - 4) / 4);
    v += jitter(0.35);
    cgm.push({ t: iso(DAY0 + (d * 24 * 60 + m) * 60000), v: round1(Math.max(3.8, v)) });
  }
}

// (c) daily weight, plateauing then STOPPING at day 5 (missing entries ARE the signal)
const weight = [];
const w0 = 92.4; // Sarah is -4.2kg over the 5-week programme by day 9
for (let d = 0; d < 5; d++) {
  weight.push({ t: iso(at(d, 7, 45)), v: round1(w0 - d * 0.08 + jitter(0.1)) });
}

// (d) dose-confirmation log; week-5 Wednesday (day 6) unconfirmed
const doses = [
  { t: iso(at(-1, 18, 0)), medication: "tirzepatide", dose: "5mg", confirmed: true, note: "week 5 first dose at 5mg" },
  { t: iso(at(6, 18, 0)), medication: "tirzepatide", dose: "5mg", confirmed: false, note: "week 5 Wednesday dose window passed unconfirmed" },
];
for (let d = 0; d < DAYS; d++) {
  doses.push({ t: iso(at(d, 8, 0)), medication: "metformin", dose: "500mg", confirmed: d < 5 });
  doses.push({ t: iso(at(d, 8, 0)), medication: "ramipril", dose: "5mg", confirmed: d < 5 });
}
doses.sort((a, b) => a.t.localeCompare(b.t));

// (e) daily step counts dropping ~40% in the final 4 days
const activity = [];
for (let d = 0; d < DAYS; d++) {
  const base = 7800;
  const v = d >= 5 ? base * 0.6 : base;
  activity.push({ t: iso(at(d, 23, 59)), steps: Math.round(v + jitter(400)) });
}

const fixture = {
  patient_ref: "pat_sarah_001",
  start: iso(DAY0),
  days: DAYS,
  description:
    "Five aligned series over 9 days for the Sentinel demo: BP morning surge (final 3 mornings >= 150/95), CGM with dawn elevation nights 7-8 and TIR ~68%, weight logging stopping at day 5, week-5 Wednesday dose unconfirmed, activity down ~40% final 4 days.",
  series: {
    bp,
    cgm,
    weight,
    dose_log: doses,
    activity,
  },
};

writeFileSync(
  join(__dirname, "..", "fixtures", "sarah-signals-9d.json"),
  JSON.stringify(fixture, null, 2) + "\n"
);
console.log(
  `Wrote sarah-signals-9d.json: bp=${bp.length} cgm=${cgm.length} weight=${weight.length} doses=${doses.length} activity=${activity.length}`
);
