// detectors/ — the three clinical detectors for the eMed Sentinel patient device
// (Workstream C2, PRD §4 / §5.1). All modules are PURE: (signalWindow, options) =>
// SentinelEvent[]. No DOM, no fetch, no simulator imports.

import type { SentinelEvent } from "@sentinel/shared-types";
import { detectBpSurge, type BpSurgeOptions } from "./bp-surge.js";
import { detectGlucoseTrend, type GlucoseTrendOptions } from "./glucose-trend.js";
import { detectDisengagement, type DisengagementOptions } from "./disengagement.js";
import type { DetectorContext, SignalWindow } from "./types.js";
import { createIdFactory, hoursBetween } from "./util.js";

export * from "./types.js";
export { detectBpSurge, type BpSurgeOptions } from "./bp-surge.js";
export { detectGlucoseTrend, type GlucoseTrendOptions } from "./glucose-trend.js";
export {
  detectDisengagement,
  type DisengagementOptions,
  type SymptomGrade,
} from "./disengagement.js";

export interface RunDetectorsOptions extends DetectorContext {
  bp?: Omit<BpSurgeOptions, keyof DetectorContext>;
  glucose?: Omit<GlucoseTrendOptions, keyof DetectorContext>;
  disengagement?: Omit<DisengagementOptions, keyof DetectorContext>;
  /** Window (hours) for the bp_pattern <-> headache-symptom correlation. Default 24. */
  correlation_window_hours?: number;
  /** Matches headache-class SYMPTOM entities for the Act 2->3 thread. */
  headache_pattern?: RegExp;
}

const DEFAULT_HEADACHE = /\b(head\w*|thumpy|headache|migrain\w*|temple\w*)\b/i;

/** Link two events reciprocally via `correlated_event_ids` (deduped). */
function link(a: SentinelEvent, b: SentinelEvent): void {
  const add = (evt: SentinelEvent, id: string) => {
    const ids = new Set(evt.correlated_event_ids ?? []);
    ids.add(id);
    evt.correlated_event_ids = [...ids];
  };
  add(a, b.id);
  add(b, a.id);
}

/**
 * Run all three detectors over one aligned signal window and apply cross-detector
 * correlation. When a `bp_pattern` and a headache-class SYMPTOM entity co-occur within
 * `correlation_window_hours`, the emitted events are linked via `correlated_event_ids`
 * (this powers the Act 2 -> Act 3 narrative thread).
 */
export function runDetectors(
  window: SignalWindow,
  options: RunDetectorsOptions = {}
): SentinelEvent[] {
  // One shared, deterministic id factory so every emitted event has a unique,
  // referenceable id within the run.
  const nextId = options.nextId ?? createIdFactory();
  const shared: DetectorContext = {
    now: options.now,
    patient_ref: options.patient_ref,
    window_hours: options.window_hours,
    pii_types_removed: options.pii_types_removed,
    nextId,
  };

  const events: SentinelEvent[] = [
    ...detectBpSurge(window, { ...shared, ...options.bp }),
    ...detectGlucoseTrend(window, { ...shared, ...options.glucose }),
    ...detectDisengagement(window, { ...shared, ...options.disengagement }),
  ];

  correlate(events, options);
  return events;
}

/** Apply the bp_pattern <-> headache-symptom correlation in place. */
export function correlate(
  events: SentinelEvent[],
  options: Pick<RunDetectorsOptions, "correlation_window_hours" | "headache_pattern"> = {}
): void {
  const windowHours = options.correlation_window_hours ?? 24;
  const headachePattern = options.headache_pattern ?? DEFAULT_HEADACHE;

  const bpEvents = events.filter((e) => e.kind === "bp_pattern");
  if (bpEvents.length === 0) return;

  // Headache-class symptoms carried on emitted side_effect / symptom_report events.
  const symptomEvents = events.filter(
    (e) =>
      (e.kind === "side_effect" || e.kind === "symptom_report") &&
      e.entities.some((ent) => ent.label === "SYMPTOM" && headachePattern.test(ent.text))
  );

  for (const bp of bpEvents) {
    for (const se of symptomEvents) {
      if (Math.abs(hoursBetween(se.created_at, bp.created_at)) <= windowHours) link(bp, se);
    }
  }
}

// ── Surface contract (src/signals.ts DetectorModule) ─────────────────────────
// One combined detector consumed by the patient-surface loader: runs all three
// detectors plus correlation over the simulator's cumulative window.
export const detectors = [
  (
    window: SignalWindow,
    ctx: { patient_ref: string; now: string }
  ): SentinelEvent[] =>
    runDetectors(window, { now: ctx.now, patient_ref: ctx.patient_ref }),
];
