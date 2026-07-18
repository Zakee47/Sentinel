// Workstream C1 — PLACEHOLDER detectors.
//
// The real, unit-tested detectors are built as pure modules in src/detectors/**
// by a parallel session and exported from src/detectors/index.ts as
// `{ detectors: Detector[] }` (see DetectorModule in signals.ts). Until they
// merge, these stand in so the patient surface fills with schema-valid
// SentinelEvents at "jump to day 9" / 60x replay. They implement the PRD §4
// Workstream C task 2 rules faithfully enough for the demo, produce STABLE ids
// (dedupe-friendly), and derive created_at from the sim clock so they stay pure.

import type { SentinelEvent } from "@sentinel/shared-types";
import type { Detector, SignalWindow, DetectorContext } from "./signals.js";

const DAY_MS = 24 * 60 * 60 * 1000;

function baseEvent(
  ctx: DetectorContext,
  parts: Pick<
    SentinelEvent,
    "id" | "source" | "severity" | "condition" | "kind" | "summary" | "metrics"
  >,
): SentinelEvent {
  return {
    patient_ref: ctx.patient_ref,
    created_at: ctx.now,
    entities: [],
    redaction: { pii_types_removed: [], bytes_left_device: 0 },
    ...parts,
  };
}

// ── bp-surge (hypertension, Act 1) ───────────────────────────────────────────
export const bpSurgeDetector: Detector = (win, ctx) => {
  const mornings = win.bp
    .filter((b) => b.context === "morning")
    .sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
  if (mornings.length < 3) return [];

  const last3 = mornings.slice(-3);
  const threeHigh = last3.every((m) => m.systolic >= 150);

  const baselinePool = mornings.slice(0, Math.max(1, mornings.length - 3));
  const baseline =
    baselinePool.reduce((s, m) => s + m.systolic, 0) / baselinePool.length;
  const latest = mornings[mornings.length - 1]!.systolic;
  const tenPctRise = latest >= baseline * 1.1;

  if (!threeHigh && !tenPctRise) return [];

  const lastN = mornings.slice(-5).map((m) => ({
    systolic: m.systolic,
    diastolic: m.diastolic,
  }));

  return [
    baseEvent(ctx, {
      id: `evt_${ctx.patient_ref}_bp_pattern`,
      source: "bp_detector",
      severity: "attention",
      condition: "hypertension",
      kind: "bp_pattern",
      summary: `Morning blood pressure has been building — the last ${last3.length} mornings averaged around ${Math.round(
        last3.reduce((s, m) => s + m.systolic, 0) / last3.length,
      )}/${Math.round(
        last3.reduce((s, m) => s + m.diastolic, 0) / last3.length,
      )}, up from a ${Math.round(baseline)} baseline.`,
      metrics: {
        bp_mornings: lastN,
        trend: "rising",
        window_hours: 24 * 5,
      },
    }),
  ];
};

// ── glucose-trend (T2D, Act 3) ───────────────────────────────────────────────
function dawnAveragesByDay(win: SignalWindow): { day: string; avg: number }[] {
  const buckets = new Map<string, number[]>();
  for (const c of win.cgm) {
    const hour = Number(c.t.slice(11, 13));
    if (hour >= 4 && hour < 6) {
      const day = c.t.slice(0, 10);
      const arr = buckets.get(day) ?? [];
      arr.push(c.v);
      buckets.set(day, arr);
    }
  }
  return [...buckets.entries()]
    .map(([day, vs]) => ({ day, avg: vs.reduce((s, v) => s + v, 0) / vs.length }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

export const glucoseTrendDetector: Detector = (win, ctx) => {
  if (win.cgm.length < 48) return [];
  const dawn = dawnAveragesByDay(win);
  if (dawn.length < 3) return [];

  const recent = dawn.slice(-2);
  const baselinePool = dawn.slice(0, Math.max(1, dawn.length - 2));
  const baseline =
    baselinePool.reduce((s, d) => s + d.avg, 0) / baselinePool.length;
  const recentAvg = recent.reduce((s, d) => s + d.avg, 0) / recent.length;
  const dawnSlope = recentAvg - baseline;

  const inRange = win.cgm.filter((c) => c.v >= 3.9 && c.v <= 10).length;
  const tir = Math.round((inRange / win.cgm.length) * 100);

  // dawn-slope rule OR TIR-delta rule
  if (dawnSlope < 0.25 && tir >= 70) return [];

  return [
    baseEvent(ctx, {
      id: `evt_${ctx.patient_ref}_glucose_pattern`,
      source: "glucose_detector",
      severity: "attention",
      condition: "t2d",
      kind: "glucose_pattern",
      summary: `A mild dawn glucose rise has appeared over the last couple of nights (about +${dawnSlope.toFixed(
        1,
      )} mmol/L), with time-in-range around ${tir}%.`,
      metrics: {
        fasting_glucose_mmol: recent.map((d) => Number(d.avg.toFixed(1))),
        time_in_range_pct: tir,
        trend: "rising",
        window_hours: 72,
      },
    }),
  ];
};

// ── disengagement (GLP-1 cliff, Act 2) ───────────────────────────────────────
export const disengagementDetector: Detector = (win, ctx) => {
  const nowMs = Date.parse(ctx.now);

  // missed-dose: a tirzepatide dose whose window (+24h) has passed unconfirmed
  const missedDose = win.dose_log.find(
    (d) =>
      d.medication === "tirzepatide" &&
      !d.confirmed &&
      nowMs - Date.parse(d.t) >= DAY_MS,
  );

  // engagement-fade: no weight log >= 72h AND activity down >= 30% vs baseline
  const weightTimes = win.weight.map((w) => Date.parse(w.t));
  const lastWeightMs = weightTimes.length ? Math.max(...weightTimes) : NaN;
  const hoursSinceWeight = Number.isNaN(lastWeightMs)
    ? Infinity
    : (nowMs - lastWeightMs) / (60 * 60 * 1000);

  const acts = win.activity
    .slice()
    .sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
  let activityDrop = 0;
  if (acts.length >= 4) {
    const baseSteps =
      acts.slice(0, Math.max(1, acts.length - 3)).reduce((s, a) => s + a.steps, 0) /
      Math.max(1, acts.length - 3);
    const recentSteps =
      acts.slice(-3).reduce((s, a) => s + a.steps, 0) / 3;
    activityDrop = baseSteps > 0 ? 1 - recentSteps / baseSteps : 0;
  }

  const fade = hoursSinceWeight >= 72 && activityDrop >= 0.3;

  if (!missedDose && !fade) return [];

  const daysSinceLog = Number.isFinite(hoursSinceWeight)
    ? Math.floor(hoursSinceWeight / 24)
    : undefined;

  const reasons: string[] = [];
  if (missedDose) reasons.push("this week's dose hasn't been confirmed");
  if (fade)
    reasons.push(
      `weight logging paused for ${daysSinceLog ?? 3}+ days and activity is down ~${Math.round(
        activityDrop * 100,
      )}%`,
    );

  return [
    baseEvent(ctx, {
      id: `evt_${ctx.patient_ref}_disengagement_pattern`,
      source: "disengagement_detector",
      severity: "attention",
      condition: "glp1_program",
      kind: "disengagement_pattern",
      summary: `Signs of a tough week — ${reasons.join(" and ")}.`,
      metrics: {
        days_since_last_log: daysSinceLog,
        dose_confirmed: missedDose ? false : undefined,
        trend: "falling",
        window_hours: 96,
      },
    }),
  ];
};

export const placeholderDetectors: Detector[] = [
  bpSurgeDetector,
  glucoseTrendDetector,
  disengagementDetector,
];
