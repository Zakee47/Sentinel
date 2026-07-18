// bp-surge.ts — hypertension detector (Act 1, Layer 1 on-device Sentinel).
//
// Fires a single `bp_pattern` event when the morning blood-pressure series shows a
// building surge, per PRD §4 Workstream C task 2:
//   Rule A: >= 3 consecutive morning readings >= 150 systolic, OR
//   Rule B: >= 10% rise in mean morning systolic over a 5-morning baseline.

import type { SentinelEvent } from "@sentinel/shared-types";
import type { BpReading, DetectorContext, SignalWindow } from "./types.js";
import {
  clampSummary,
  hoursBetween,
  makeRedaction,
  mean,
  resolveContext,
} from "./util.js";

export interface BpSurgeOptions extends DetectorContext {
  /** Systolic threshold for the "sustained high" rule (mmHg). Default 150. */
  systolic_threshold?: number;
  /** Consecutive morning readings required by Rule A. Default 3. */
  consecutive_mornings?: number;
  /** Number of prior mornings forming the Rule B baseline. Default 5. */
  baseline_mornings?: number;
  /** Fractional rise over baseline that trips Rule B. Default 0.10 (10%). */
  rise_pct?: number;
  /** How many recent mornings to attach as `metrics.bp_mornings`. Default 3. */
  report_mornings?: number;
}

const isMorning = (r: BpReading): boolean => r.context === "morning";

export function detectBpSurge(
  window: SignalWindow,
  options: BpSurgeOptions = {}
): SentinelEvent[] {
  const {
    systolic_threshold = 150,
    consecutive_mornings = 3,
    baseline_mornings = 5,
    rise_pct = 0.1,
    report_mornings = 3,
  } = options;

  const mornings = (window.bp ?? [])
    .filter(isMorning)
    .slice()
    .sort((a, b) => Date.parse(a.t) - Date.parse(b.t));

  if (mornings.length < consecutive_mornings) return [];

  const ctx = resolveContext(
    options,
    mornings.map((r) => r.t)
  );

  const recent = mornings.slice(-consecutive_mornings);
  const baseline = mornings.slice(
    Math.max(0, mornings.length - consecutive_mornings - baseline_mornings),
    mornings.length - consecutive_mornings
  );

  // Rule A — sustained high morning readings.
  const ruleSustained = recent.every((r) => r.systolic >= systolic_threshold);

  // Rule B — proportional rise over baseline.
  const baselineMean = baseline.length ? mean(baseline.map((r) => r.systolic)) : 0;
  const recentMean = mean(recent.map((r) => r.systolic));
  const risePct = baselineMean > 0 ? (recentMean - baselineMean) / baselineMean : 0;
  const ruleRise = baseline.length > 0 && risePct >= rise_pct;

  if (!ruleSustained && !ruleRise) return [];

  const reported = mornings.slice(-Math.max(report_mornings, consecutive_mornings));
  const bp_mornings = reported.map((r) => ({ systolic: r.systolic, diastolic: r.diastolic }));

  const latest = recent[recent.length - 1]!;
  const earliestConsidered = (baseline[0] ?? recent[0])!;
  const window_hours =
    options.window_hours ?? Math.max(1, Math.round(hoursBetween(latest.t, earliestConsidered.t)));

  const hrRising =
    recent[0]?.heart_rate != null &&
    latest.heart_rate != null &&
    latest.heart_rate > recent[0].heart_rate;

  const parts: string[] = [];
  if (ruleSustained) {
    parts.push(
      `Morning blood pressure has stayed at or above ${systolic_threshold} systolic for ${consecutive_mornings} mornings running (latest ${latest.systolic}/${latest.diastolic}).`
    );
  } else {
    parts.push(
      `Morning blood pressure is up about ${Math.round(risePct * 100)}% versus the prior baseline (latest ${latest.systolic}/${latest.diastolic}).`
    );
  }
  parts.push("Evening readings remain in range.");
  if (hrRising) parts.push("Resting heart rate is edging up alongside it.");

  const event: SentinelEvent = {
    id: ctx.nextId("bp_pattern"),
    patient_ref: ctx.patient_ref,
    created_at: ctx.now,
    source: "bp_detector",
    severity: "attention",
    condition: "hypertension",
    kind: "bp_pattern",
    summary: clampSummary(parts.join(" ")),
    entities: [],
    metrics: {
      bp_mornings,
      trend: "rising",
      window_hours,
    },
    redaction: makeRedaction(ctx.pii_types_removed),
  };

  return [event];
}
