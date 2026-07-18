// disengagement.ts — GLP-1 titration-cliff detector (Act 2, Layer 2 voice + generative UI).
//
// Emits up to three events, per PRD §4 Workstream C task 2:
//   missed-dose rule       -> kind "adherence_gap"        (dose window + grace passed unconfirmed)
//   engagement-fade rule   -> kind "disengagement_pattern"(no weight log >= 72h AND activity down >= 30%)
//   side-effect-severity   -> kind "side_effect"          (SYMPTOM entities graded mild/moderate/severe)

import type { SentinelEvent } from "@sentinel/shared-types";
import type {
  DetectorContext,
  DoseLogEntry,
  SignalWindow,
  TimedEntity,
} from "./types.js";
import {
  clampSummary,
  hoursBetween,
  makeRedaction,
  mean,
  ms,
  resolveContext,
  round,
  toEntity,
} from "./util.js";

export type SymptomGrade = "mild" | "moderate" | "severe";

export interface DisengagementOptions extends DetectorContext {
  /** Medication whose missed dose matters (the weekly GLP-1). Default "tirzepatide". */
  target_medication?: string;
  /** Grace hours after a scheduled dose before it counts as missed. Default 24. */
  dose_grace_hours?: number;
  /** Hours without a weight log that count as fade. Default 72. */
  weight_gap_hours?: number;
  /** Trailing days treated as "recent" activity. Default 4. */
  recent_activity_days?: number;
  /** Fractional activity drop vs baseline that counts as fade. Default 0.30. */
  activity_drop_pct?: number;
  /** Program-start weight (kg) for `weight_kg_delta_program`; else computed from series. */
  program_start_weight_kg?: number;
  /** Regex/keyword grading for symptom severity (overrides defaults). */
  symptom_grading?: { severe?: RegExp; moderate?: RegExp };
}

const DEFAULT_SEVERE = /\b(severe|unbearable|vomit\w*|can'?t keep|constant|all day|every day)\b/i;
const DEFAULT_MODERATE = /\b(most|frequent\w*|nearly|really|quite|bad|worse|thumpy)\b/i;

function gradeSymptom(
  entity: TimedEntity,
  grading: { severe?: RegExp; moderate?: RegExp }
): SymptomGrade {
  const text = entity.text.toLowerCase();
  if ((grading.severe ?? DEFAULT_SEVERE).test(text)) return "severe";
  if ((grading.moderate ?? DEFAULT_MODERATE).test(text)) return "moderate";
  return "mild";
}

const GRADE_RANK: Record<SymptomGrade, number> = { mild: 0, moderate: 1, severe: 2 };
const GRADE_SEVERITY: Record<SymptomGrade, SentinelEvent["severity"]> = {
  mild: "info",
  moderate: "attention",
  severe: "urgent",
};

export function detectDisengagement(
  window: SignalWindow,
  options: DisengagementOptions = {}
): SentinelEvent[] {
  const {
    target_medication = "tirzepatide",
    dose_grace_hours = 24,
    weight_gap_hours = 72,
    recent_activity_days = 4,
    activity_drop_pct = 0.3,
  } = options;

  const allTimestamps: string[] = [
    ...(window.dose_log ?? []).map((d) => d.t),
    ...(window.weight ?? []).map((w) => w.t),
    ...(window.activity ?? []).map((a) => a.t),
    ...(window.entities ?? []).flatMap((e) => (e.observed_at ? [e.observed_at] : [])),
  ];
  const ctx = resolveContext(options, allTimestamps);
  const events: SentinelEvent[] = [];

  // --- Rule 1: missed dose --------------------------------------------------
  const missed: DoseLogEntry | undefined = (window.dose_log ?? [])
    .filter(
      (d) =>
        d.medication.toLowerCase() === target_medication.toLowerCase() &&
        !d.confirmed &&
        hoursBetween(ctx.now, d.t) >= dose_grace_hours
    )
    .sort((a, b) => ms(b.t) - ms(a.t))[0];

  if (missed) {
    const hrsSince = Math.round(hoursBetween(ctx.now, missed.t));
    events.push({
      id: ctx.nextId("adherence_gap"),
      patient_ref: ctx.patient_ref,
      created_at: ctx.now,
      source: "disengagement_detector",
      severity: "attention",
      condition: "glp1_program",
      kind: "adherence_gap",
      summary: clampSummary(
        `This week's ${missed.dose} weekly injection went unconfirmed — the dose window passed about ${hrsSince}h ago with no check-in.`
      ),
      entities: [],
      metrics: {
        dose_confirmed: false,
        days_since_last_log: round(hrsSince / 24, 1),
        trend: "stable",
        window_hours: options.window_hours ?? Math.max(dose_grace_hours, hrsSince),
      },
      redaction: makeRedaction(ctx.pii_types_removed),
    });
  }

  // --- Rule 2: engagement fade (weight gap AND activity drop) ---------------
  const weights = (window.weight ?? []).slice().sort((a, b) => ms(a.t) - ms(b.t));
  const activity = (window.activity ?? []).slice().sort((a, b) => ms(a.t) - ms(b.t));

  const lastWeight = weights[weights.length - 1];
  const weightGapHours = lastWeight ? hoursBetween(ctx.now, lastWeight.t) : Infinity;
  const weightFade = weightGapHours >= weight_gap_hours;

  let activityDrop = 0;
  let activityFade = false;
  if (activity.length > recent_activity_days) {
    const recent = activity.slice(-recent_activity_days);
    const baseline = activity.slice(0, activity.length - recent_activity_days);
    const baselineMean = mean(baseline.map((a) => a.steps));
    const recentMean = mean(recent.map((a) => a.steps));
    activityDrop = baselineMean > 0 ? (baselineMean - recentMean) / baselineMean : 0;
    activityFade = activityDrop >= activity_drop_pct;
  }

  if (weightFade && activityFade) {
    const daysSinceWeight = Number.isFinite(weightGapHours)
      ? round(weightGapHours / 24, 1)
      : undefined;
    const startWeight = options.program_start_weight_kg ?? weights[0]?.v;
    const deltaProgram =
      startWeight != null && lastWeight ? round(lastWeight.v - startWeight, 1) : undefined;

    events.push({
      id: ctx.nextId("disengagement_pattern"),
      patient_ref: ctx.patient_ref,
      created_at: ctx.now,
      source: "disengagement_detector",
      severity: "attention",
      condition: "glp1_program",
      kind: "disengagement_pattern",
      summary: clampSummary(
        `Engagement is fading: no weight logged for about ${daysSinceWeight ?? "several"} days and daily steps are down roughly ${Math.round(activityDrop * 100)}%. Classic week-five dip — a good moment to reach out.`
      ),
      entities: [],
      metrics: {
        days_since_last_log: daysSinceWeight,
        weight_kg_delta_program: deltaProgram,
        trend: "falling",
        window_hours: options.window_hours ?? weight_gap_hours,
      },
      redaction: makeRedaction(ctx.pii_types_removed),
    });
  }

  // --- Rule 3: side-effect severity (from voice-note SYMPTOM entities) ------
  const symptoms = (window.entities ?? []).filter((e) => e.label === "SYMPTOM");
  if (symptoms.length > 0) {
    const grading = options.symptom_grading ?? {};
    const graded = symptoms.map((e) => ({ entity: e, grade: gradeSymptom(e, grading) }));
    const worst = graded.reduce((a, b) => (GRADE_RANK[b.grade] > GRADE_RANK[a.grade] ? b : a));
    const observedAt = symptoms.find((s) => s.observed_at)?.observed_at;

    events.push({
      id: ctx.nextId("side_effect"),
      patient_ref: ctx.patient_ref,
      created_at: observedAt ?? ctx.now,
      source: "disengagement_detector",
      severity: GRADE_SEVERITY[worst.grade],
      condition: "glp1_program",
      kind: "side_effect",
      summary: clampSummary(
        `Reported side effects graded ${worst.grade}: ${graded.map((g) => `${g.entity.text} (${g.grade})`).join(", ")}. Common in week five after a dose step-up.`
      ),
      entities: symptoms.map(toEntity),
      metrics: {
        trend: "stable",
        window_hours: options.window_hours ?? 24,
      },
      redaction: makeRedaction(ctx.pii_types_removed),
    });
  }

  return events;
}
