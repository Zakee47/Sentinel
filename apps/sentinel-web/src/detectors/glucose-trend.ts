// glucose-trend.ts — Type 2 diabetes detector (Act 3, Layer 3 MCP bridge).
//
// Fires a single `glucose_pattern` event from CGM data, per PRD §4 Workstream C task 2:
//   dawn-slope rule: overnight-nadir -> pre-breakfast rise is elevated (dawn phenomenon),
//   TIR-delta  rule: time-in-range has dropped over the window (or sits below a floor).
// Metrics carry a downsampled daily fasting series + TIR suitable for the
// `interpret_biomarkers` EvidenceChart.

import type { SentinelEvent } from "@sentinel/shared-types";
import type { CgmSample, DetectorContext, SignalWindow } from "./types.js";
import {
  clampSummary,
  dayKey,
  hourOf,
  makeRedaction,
  mean,
  ms,
  resolveContext,
  round,
} from "./util.js";

export interface GlucoseTrendOptions extends DetectorContext {
  /** TIR target band (mmol/L). Defaults to the ADA-standard 3.9–10.0. */
  tir_low?: number;
  tir_high?: number;
  /** Overnight nadir search window (UTC hours, [start, end)). Default [2, 5). */
  nadir_hours?: [number, number];
  /** Pre-breakfast fasting search window (UTC hours, [start, end)). Default [6, 8). */
  fasting_hours?: [number, number];
  /** Days at the end of the series treated as "recent". Default 2. */
  recent_days?: number;
  /** Days before the recent block forming the baseline. Default 5. */
  baseline_days?: number;
  /** Recent mean dawn slope (mmol/L) that trips the rule on its own. Default 2.0. */
  dawn_slope_threshold?: number;
  /** Recent-minus-baseline dawn-slope rise (mmol/L) that trips the rule. Default 0.8. */
  dawn_slope_rise?: number;
  /** Baseline-minus-recent TIR drop (percentage points) that trips the rule. Default 8. */
  tir_delta_threshold?: number;
  /** Recent TIR (%) below this trips the rule. Default 70. */
  tir_floor?: number;
}

interface DayStats {
  day: string;
  t: string; // representative timestamp (fasting reading time or day midpoint)
  nadir: number | null;
  fasting: number | null;
  slope: number | null;
}

function summariseDays(
  cgm: readonly CgmSample[],
  nadirHours: [number, number],
  fastingHours: [number, number]
): DayStats[] {
  const byDay = new Map<string, CgmSample[]>();
  for (const s of cgm) {
    const k = dayKey(s.t);
    const arr = byDay.get(k);
    if (arr) arr.push(s);
    else byDay.set(k, [s]);
  }
  const inWin = (h: number, [lo, hi]: [number, number]) => h >= lo && h < hi;
  return [...byDay.keys()]
    .sort()
    .map((day) => {
      const rows = byDay.get(day)!;
      const nadirRows = rows.filter((r) => inWin(hourOf(r.t), nadirHours));
      const fastingRows = rows.filter((r) => inWin(hourOf(r.t), fastingHours));
      const nadir = nadirRows.length ? Math.min(...nadirRows.map((r) => r.v)) : null;
      const fasting = fastingRows.length ? Math.max(...fastingRows.map((r) => r.v)) : null;
      const rep = fastingRows[0] ?? rows[0]!;
      return {
        day,
        t: rep.t,
        nadir,
        fasting,
        slope: nadir != null && fasting != null ? round(fasting - nadir, 2) : null,
      };
    });
}

function tirPct(cgm: readonly CgmSample[], low: number, high: number): number | null {
  if (cgm.length === 0) return null;
  const inRange = cgm.filter((s) => s.v >= low && s.v <= high).length;
  return round((inRange / cgm.length) * 100, 1);
}

export function detectGlucoseTrend(
  window: SignalWindow,
  options: GlucoseTrendOptions = {}
): SentinelEvent[] {
  const {
    tir_low = 3.9,
    tir_high = 10.0,
    nadir_hours = [2, 5],
    fasting_hours = [6, 8],
    recent_days = 2,
    baseline_days = 5,
    dawn_slope_threshold = 2.0,
    dawn_slope_rise = 0.8,
    tir_delta_threshold = 8,
    tir_floor = 70,
  } = options;

  const cgm = (window.cgm ?? []).slice().sort((a, b) => ms(a.t) - ms(b.t));
  if (cgm.length === 0) return [];

  const ctx = resolveContext(
    options,
    cgm.map((s) => s.t)
  );
  const window_hours = options.window_hours ?? 72;

  const days = summariseDays(cgm, nadir_hours, fasting_hours);
  const withSlope = days.filter((d) => d.slope != null);
  if (withSlope.length < recent_days + 1) return [];

  const recent = withSlope.slice(-recent_days);
  const baseline = withSlope.slice(
    Math.max(0, withSlope.length - recent_days - baseline_days),
    withSlope.length - recent_days
  );

  const recentSlope = mean(recent.map((d) => d.slope!));
  const baselineSlope = baseline.length ? mean(baseline.map((d) => d.slope!)) : 0;
  const slopeRise = recentSlope - baselineSlope;

  const dawnRule =
    recentSlope >= dawn_slope_threshold ||
    (baseline.length > 0 && slopeRise >= dawn_slope_rise);

  // TIR over the recent window vs the earlier part of the supplied data.
  const cutoff = ms(ctx.now) - window_hours * 3_600_000;
  const recentCgm = cgm.filter((s) => ms(s.t) >= cutoff);
  const baselineCgm = cgm.filter((s) => ms(s.t) < cutoff);
  const recentTir = tirPct(recentCgm.length ? recentCgm : cgm, tir_low, tir_high);
  const baselineTir = tirPct(baselineCgm, tir_low, tir_high);
  const tirDelta = baselineTir != null && recentTir != null ? baselineTir - recentTir : 0;

  const tirRule =
    recentTir != null &&
    (recentTir < tir_floor || (baselineTir != null && tirDelta >= tir_delta_threshold));

  if (!dawnRule && !tirRule) return [];

  const fastingSeries = days
    .filter((d) => d.fasting != null)
    .map((d) => round(d.fasting!, 1));

  const parts: string[] = [];
  if (dawnRule) {
    parts.push(
      `Early-morning glucose is climbing before breakfast — the pre-meal rise has grown to about +${round(recentSlope, 1)} mmol/L (was +${round(baselineSlope, 1)}).`
    );
  }
  if (tirRule && recentTir != null) {
    parts.push(`Time in range has eased to ${recentTir}%.`);
  } else if (recentTir != null) {
    parts.push(`Time in range is holding around ${recentTir}%.`);
  }
  parts.push("Overall levels are still steady, so this is a trend to watch, not a crisis.");

  const event: SentinelEvent = {
    id: ctx.nextId("glucose_pattern"),
    patient_ref: ctx.patient_ref,
    created_at: ctx.now,
    source: "glucose_detector",
    severity: "attention",
    condition: "t2d",
    kind: "glucose_pattern",
    summary: clampSummary(parts.join(" ")),
    entities: [],
    metrics: {
      fasting_glucose_mmol: fastingSeries,
      time_in_range_pct: recentTir ?? undefined,
      trend: dawnRule ? "rising" : "stable",
      window_hours,
    },
    redaction: makeRedaction(ctx.pii_types_removed),
  };

  return [event];
}
