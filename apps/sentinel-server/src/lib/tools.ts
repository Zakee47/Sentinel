import {
  GetCarePlanOutputSchema,
  InterpretBiomarkersOutputSchema,
  OrderTestKitOutputSchema,
  RequestTitrationOutputSchema,
  EscalateToClinicianOutputSchema,
  type GetCarePlanInput,
  type GetCarePlanOutput,
  type InterpretBiomarkersInput,
  type InterpretBiomarkersOutput,
  type OrderTestKitInput,
  type OrderTestKitOutput,
  type RequestTitrationInput,
  type RequestTitrationOutput,
  type EscalateToClinicianInput,
  type EscalateToClinicianOutput,
  type Chart,
  type QueueItem,
  type SentinelEvent,
} from "@sentinel/shared-types";
import type { AuditLog } from "./audit.js";
import { loadFhirBundle, loadSignals, type SignalsFixture } from "./fixtures.js";
import { newRequestId, type QueueStore } from "./queue-store.js";

// The 5 eMed MCP tools (PRD §5.2), as pure-ish handlers so they are unit-testable
// and callable from both the Skybridge tool registrations and tests.
//
// READ tools are fixture-backed (USE_FIXTURE=1 is the default; Medplum is owned
// by another workstream). ACTION tools append to the audit log, create a
// QueueItem, and NEVER return an executed/success status (privacy rule 5).

export interface ToolDeps {
  queue: QueueStore;
  audit: AuditLog;
  events: SentinelEvent[];
  caller?: string;
}

const PATIENT_DISPLAY = "Sarah Mitchell"; // re-identified only in clinician UI

// ---------------------------------------------------------------- get_care_plan

interface FhirMedicationRequest {
  resourceType: "MedicationRequest";
  medicationCodeableConcept?: { text?: string };
  dosageInstruction?: { text?: string }[];
  reasonReference?: { reference: string }[];
}

interface FhirCondition {
  resourceType: "Condition";
  id?: string;
  code?: { text?: string };
}

const CONDITION_KEYS: { match: RegExp; key: "obesity" | "t2d" | "hypertension" }[] = [
  { match: /obesity/i, key: "obesity" },
  { match: /diabetes/i, key: "t2d" },
  { match: /hypertens/i, key: "hypertension" },
];

export function getCarePlan(_input: GetCarePlanInput): GetCarePlanOutput {
  const bundle = loadFhirBundle();
  const resources = bundle.entry.map((e) => e.resource);
  const conditions = resources.filter(
    (r): r is FhirCondition & Record<string, unknown> => r.resourceType === "Condition"
  );
  const meds = resources.filter(
    (r): r is FhirMedicationRequest & Record<string, unknown> =>
      r.resourceType === "MedicationRequest"
  );

  const conditionKey = (text: string) =>
    CONDITION_KEYS.find((c) => c.match.test(text))?.key;

  const conditionKeys = conditions
    .map((c) => conditionKey(c.code?.text ?? ""))
    .filter((k): k is "obesity" | "t2d" | "hypertension" => k !== undefined);

  const conditionTextById = new Map(
    conditions.map((c) => [`Condition/${c.id}`, c.code?.text ?? "unknown"])
  );

  const medications = meds.map((m) => {
    const text = m.medicationCodeableConcept?.text ?? "unknown";
    const dosage = m.dosageInstruction?.[0]?.text ?? "";
    const doseMatch = text.match(/(\d+(?:\.\d+)?\s*mg)/i) ?? dosage.match(/(\d+(?:\.\d+)?\s*mg)/i);
    const schedule = /weekly/i.test(text + dosage)
      ? "once weekly"
      : /twice daily/i.test(text + dosage)
        ? "twice daily"
        : "once daily";
    const reasons = (m.reasonReference ?? [])
      .map((r) => conditionTextById.get(r.reference))
      .filter((t): t is string => t !== undefined);
    return {
      name: text.replace(/\s*\d+(?:\.\d+)?\s*mg.*$/i, "").trim() || text,
      dose: doseMatch?.[1] ?? "n/a",
      schedule,
      for: reasons.join(" + ") || "general",
    };
  });

  const signals = loadSignals();
  const doses = signals.series.dose_log;
  const adherence = doses.length
    ? Math.round((doses.filter((d) => d.confirmed).length / doses.length) * 100)
    : 0;

  return GetCarePlanOutputSchema.parse({
    program: "glp1_weight",
    week: 5,
    conditions: conditionKeys,
    medications,
    goals: [
      "Lose 10% body weight over the programme",
      "Bring HbA1c under 7.0%",
      "Keep morning blood pressure below 140/90",
      "Confirm your weekly Mounjaro dose and log weight daily",
    ],
    adherence_pct: adherence,
    care_team: [
      { name: "Dr Patel", role: "GP / prescriber" },
      { name: "Nurse Okafor", role: "GLP-1 programme nurse" },
      { name: "Sentinel", role: "on-device monitoring agent" },
    ],
  });
}

// ---------------------------------------------------------- interpret_biomarkers

const inWindow = (t: string, endMs: number, windowHours: number) => {
  const ms = new Date(t).getTime();
  return ms >= endMs - windowHours * 3_600_000 && ms <= endMs;
};

/** Downsample a dense series to at most `maxPoints` bucket means. */
export function downsample(
  points: { t: string; v: number }[],
  maxPoints: number
): { t: string; v: number }[] {
  if (points.length <= maxPoints) return points;
  const bucketSize = Math.ceil(points.length / maxPoints);
  const out: { t: string; v: number }[] = [];
  for (let i = 0; i < points.length; i += bucketSize) {
    const bucket = points.slice(i, i + bucketSize);
    const mean = bucket.reduce((s, p) => s + p.v, 0) / bucket.length;
    out.push({ t: bucket[0].t, v: Math.round(mean * 100) / 100 });
  }
  return out;
}

function buildCharts(
  signals: SignalsFixture,
  endMs: number,
  windowHours: number,
  focus: "glucose" | "bp" | "weight" | "all"
): Chart[] {
  const charts: Chart[] = [];
  if (focus === "glucose" || focus === "all") {
    const cgm = signals.series.cgm.filter((p) => inWindow(p.t, endMs, windowHours));
    charts.push({ metric: "glucose_mmol", points: downsample(cgm, 48) });
  }
  if (focus === "bp" || focus === "all") {
    const bp = signals.series.bp
      .filter((p) => inWindow(p.t, endMs, windowHours))
      .map((p) => ({ t: p.t, v: p.systolic }));
    charts.push({ metric: "bp_systolic", points: downsample(bp, 48) });
  }
  if (focus === "weight" || focus === "all") {
    // Weight uses the full fixture range: the STOPPED logging is the signal,
    // and the -4.2kg programme trend is the reason to stay.
    const weight = signals.series.weight.map((p) => ({ t: p.t, v: p.v }));
    charts.push({ metric: "weight_kg", points: downsample(weight, 48) });
  }
  return charts;
}

export function interpretBiomarkers(
  input: InterpretBiomarkersInput
): InterpretBiomarkersOutput {
  const signals = loadSignals();
  const windowHours = input.window_hours ?? 72;
  const focus = input.focus ?? "all";
  const endMs = new Date(signals.start).getTime() + signals.days * 86_400_000;

  const flags: InterpretBiomarkersOutput["flags"] = [];

  // BP morning surge: last 3 morning readings >= 150/95
  const mornings = signals.series.bp.filter((p) => p.context === "morning");
  const last3 = mornings.slice(-3);
  const bpSurge =
    last3.length === 3 && last3.every((p) => p.systolic >= 150 && p.diastolic >= 95);
  if (bpSurge) flags.push("bp_pattern");

  // Glucose: dawn elevation + TIR within window
  const cgmWindow = signals.series.cgm.filter((p) => inWindow(p.t, endMs, windowHours));
  const tir = cgmWindow.length
    ? Math.round(
        (cgmWindow.filter((p) => p.v >= 3.9 && p.v <= 10).length / cgmWindow.length) * 100
      )
    : 0;
  const dawn = cgmWindow.filter((p) => {
    const h = new Date(p.t).getUTCHours();
    return h >= 4 && h < 8;
  });
  const rest = cgmWindow.filter((p) => {
    const h = new Date(p.t).getUTCHours();
    return h >= 0 && h < 4;
  });
  const mean = (xs: { v: number }[]) =>
    xs.length ? xs.reduce((s, p) => s + p.v, 0) / xs.length : 0;
  const dawnElevated = dawn.length > 0 && rest.length > 0 && mean(dawn) - mean(rest) >= 0.5;
  if (dawnElevated) flags.push("glucose_pattern");

  // Disengagement: weight logging stopped >= 72h before window end
  const lastWeight = signals.series.weight.at(-1);
  const daysSinceLog = lastWeight
    ? Math.floor((endMs - new Date(lastWeight.t).getTime()) / 86_400_000)
    : signals.days;
  if (daysSinceLog >= 3) flags.push("disengagement_pattern");

  const missedDose = signals.series.dose_log.some((d) => !d.confirmed);
  if (missedDose) flags.push("adherence_gap");

  const charts = buildCharts(signals, endMs, windowHours, focus);

  const headline = dawnElevated
    ? "Your glucose is running a little higher before breakfast, but most of your day is still in a healthy range."
    : "Your glucose has stayed in a healthy range for most of the day.";

  const detailParts = [
    `Over the last ${windowHours} hours you were in your target glucose range about ${tir}% of the time — a mild early-morning rise is the main pattern, and it is common in week 5 of a dose change.`,
  ];
  if (bpSurge) {
    detailParts.push(
      "Your morning blood pressure has also been running high for three mornings in a row. These two patterns are connected: staying on your current medication protects both your glucose and your blood-pressure progress, so the answer is usually to go slower, not to stop."
    );
  }
  if (daysSinceLog >= 3 || missedDose) {
    detailParts.push(
      `You last logged your weight ${daysSinceLog} days ago and one weekly dose was not confirmed — worth mentioning to your care team along with the nausea.`
    );
  }

  return InterpretBiomarkersOutputSchema.parse({
    headline,
    detail: detailParts.join(" "),
    flags,
    charts,
    confidence: cgmWindow.length > 0 ? "clear" : "insufficient_data",
  });
}

// ------------------------------------------------------------- ACTION helpers

function recentEvents(events: SentinelEvent[], ids?: string[]): SentinelEvent[] {
  if (ids && ids.length > 0) return events.filter((e) => ids.includes(e.id));
  return events.slice(-5);
}

function createQueueItem(
  deps: ToolDeps,
  tool: string,
  input: Record<string, unknown> & { patient_ref: string },
  draftSummary: string,
  evidenceEventIds?: string[]
): QueueItem {
  const signals = loadSignals();
  const endMs = new Date(signals.start).getTime() + signals.days * 86_400_000;
  return deps.queue.create({
    id: newRequestId("q"),
    created_at: new Date().toISOString(),
    patient_ref: input.patient_ref,
    patient_display: PATIENT_DISPLAY,
    origin: "mcp_tool",
    request: { tool, input },
    evidence: {
      events: recentEvents(deps.events, evidenceEventIds),
      charts: buildCharts(signals, endMs, 72, "all"),
    },
    draft_summary: draftSummary,
    status: "pending",
  });
}

const audited = (deps: ToolDeps, tool: string, input: unknown) =>
  deps.audit.append(tool, deps.caller ?? "mcp", input);

// -------------------------------------------------------------- order_test_kit

const KIT_LABEL: Record<OrderTestKitInput["kit_type"], string> = {
  hba1c: "HbA1c confirmatory kit",
  lipid: "lipid panel kit",
  metabolic_panel: "metabolic panel kit",
  bp_monitoring_7d: "7-day BP monitoring focus",
};

export function orderTestKit(input: OrderTestKitInput, deps: ToolDeps): OrderTestKitOutput {
  audited(deps, "order_test_kit", input);
  const item = createQueueItem(
    deps,
    "order_test_kit",
    input,
    `Agent proposes dispatching a ${KIT_LABEL[input.kit_type]}. Reason: ${input.reason}`
  );
  return OrderTestKitOutputSchema.parse({
    request_id: item.id,
    status: "pending_clinician_review",
    eta_if_approved: "2 working days after approval (next-day dispatch)",
  });
}

// ----------------------------------------------------------- request_titration

const CURRENT_DOSE = "tirzepatide 5mg weekly (week 5)";

const PROPOSED: Record<RequestTitrationInput["direction"], string> = {
  hold: "hold at 5mg for an extra 2 weeks before the next escalation",
  decrease: "step back to 2.5mg weekly and reassess in 2 weeks",
  increase: "escalate to 7.5mg weekly at the next scheduled review",
};

export function requestTitration(
  input: RequestTitrationInput,
  deps: ToolDeps
): RequestTitrationOutput {
  audited(deps, "request_titration", input);
  const item = createQueueItem(
    deps,
    "request_titration",
    input,
    `Agent proposes a dose ${input.direction}: ${PROPOSED[input.direction]}. Rationale: ${input.rationale}`,
    input.evidence_event_ids
  );
  return RequestTitrationOutputSchema.parse({
    request_id: item.id,
    status: "pending_clinician_review",
    current_dose: CURRENT_DOSE,
    proposed: PROPOSED[input.direction],
  });
}

// ------------------------------------------------------- escalate_to_clinician

export function escalateToClinician(
  input: EscalateToClinicianInput,
  deps: ToolDeps
): EscalateToClinicianOutput {
  audited(deps, "escalate_to_clinician", input);
  const item = createQueueItem(
    deps,
    "escalate_to_clinician",
    input,
    `Patient asks the care team: ${input.message}`,
    input.attach_events
  );
  return EscalateToClinicianOutputSchema.parse({
    request_id: item.id,
    status: "queued",
    expected_response: input.urgency === "urgent" ? "within 4h" : "within 24h",
  });
}
