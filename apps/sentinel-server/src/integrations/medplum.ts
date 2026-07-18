// Workstream A2 — Medplum FHIR integration with fixture fallback (PRD P0-9, §4 Workstream A task 2).
//
// A typed data-access module the MCP server can import. It reads Sarah's record
// either from a static FHIR bundle fixture (USE_FIXTURE=1, the DEFAULT — the demo
// works with zero credentials) or from a live Medplum project (@medplum/core).
//
// Both paths converge on a single FHIR R4 `Bundle`, which `bundleToCarePlanData`
// shapes into the `get_care_plan` MCP tool output (shared-types GetCarePlanOutput).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type { MedplumClient } from "@medplum/core";
import type {
  Bundle,
  CarePlan,
  Condition,
  MedicationRequest,
  Observation,
  Patient,
  Practitioner,
  Resource,
} from "@medplum/fhirtypes";
import {
  GetCarePlanOutputSchema,
  type GetCarePlanOutput,
} from "@sentinel/shared-types";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

/** True (the default) unless USE_FIXTURE is explicitly set to "0"/"false". */
export function useFixture(): boolean {
  const v = process.env.USE_FIXTURE;
  if (v === undefined) return true;
  return v !== "0" && v.toLowerCase() !== "false";
}

const __dirname = dirname(fileURLToPath(import.meta.url));
// apps/sentinel-server/src/integrations -> repo root /fixtures
const FIXTURE_PATH = join(__dirname, "..", "..", "..", "..", "fixtures", "sarah.fhir.json");

// The GLP-1 programme baseline. Adherence is a computed programme metric, not a
// native FHIR field, so it is sourced (in priority order) from: a percent-valued
// Observation whose code text mentions "adherence", else this documented default
// (PRD §1 — eMed's 90% adherence engine vs 40–60% industry average).
const DEFAULT_ADHERENCE_PCT = 90;

// ---------------------------------------------------------------------------
// Bundle acquisition (fixture vs live Medplum)
// ---------------------------------------------------------------------------

/** Strip an optional "Patient/" (or any "Type/") reference prefix to a bare id. */
function bareId(patientRef: string): string {
  const slash = patientRef.lastIndexOf("/");
  return slash >= 0 ? patientRef.slice(slash + 1) : patientRef;
}

/** Load Sarah's static FHIR bundle from fixtures/sarah.fhir.json. */
export function loadFixtureBundle(): Bundle {
  return JSON.parse(readFileSync(FIXTURE_PATH, "utf8")) as Bundle;
}

/**
 * Build an authenticated Medplum client from env
 * (MEDPLUM_CLIENT_ID / MEDPLUM_CLIENT_SECRET, optional MEDPLUM_BASE_URL).
 * Live path — untested in this session (no credentials available).
 */
export async function createMedplumClient(): Promise<MedplumClient> {
  const clientId = process.env.MEDPLUM_CLIENT_ID;
  const clientSecret = process.env.MEDPLUM_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error(
      "Medplum live mode requires MEDPLUM_CLIENT_ID and MEDPLUM_CLIENT_SECRET (or set USE_FIXTURE=1).",
    );
  }
  // Dynamic import: @medplum/core touches WebSocket at module load, so keep it
  // out of the (default) fixture path, which must run with zero runtime deps.
  const { MedplumClient } = await import("@medplum/core");
  const medplum = new MedplumClient({
    baseUrl: process.env.MEDPLUM_BASE_URL ?? "https://api.medplum.com/",
  });
  await medplum.startClientLogin(clientId, clientSecret);
  return medplum;
}

/**
 * Fetch every resource related to a patient as one FHIR Bundle.
 * Fixture mode returns the static bundle; live mode resolves the patient by
 * business identifier (falling back to a bare resource id) and calls
 * Medplum's `$everything` operation.
 */
export async function getPatientBundle(patientRef: string): Promise<Bundle> {
  if (useFixture()) return loadFixtureBundle();

  const medplum = await createMedplumClient();
  const id = bareId(patientRef);
  // Prefer resolving by the eMed business identifier; fall back to a raw id.
  const byIdentifier = await medplum.searchOne("Patient", { identifier: id });
  const patientId = byIdentifier?.id ?? id;
  return medplum.readPatientEverything(patientId);
}

// ---------------------------------------------------------------------------
// Bundle helpers
// ---------------------------------------------------------------------------

function resources(bundle: Bundle): Resource[] {
  return (bundle.entry ?? [])
    .map((e) => e.resource)
    .filter((r): r is Resource => Boolean(r));
}

function byType<T extends Resource>(bundle: Bundle, type: T["resourceType"]): T[] {
  return resources(bundle).filter((r): r is T => r.resourceType === type);
}

/** The single Patient resource for the given reference (fixture: the only one). */
export async function getPatient(patientRef: string): Promise<Patient> {
  const bundle = await getPatientBundle(patientRef);
  const patients = byType<Patient>(bundle, "Patient");
  const id = bareId(patientRef);
  const match =
    patients.find((p) => p.id === id) ??
    patients.find((p) =>
      (p.identifier ?? []).some((ident) => ident.value === id),
    ) ??
    patients[0];
  if (!match) throw new Error(`Patient not found for ref: ${patientRef}`);
  return match;
}

// ---------------------------------------------------------------------------
// FHIR -> GetCarePlanOutput shaping
// ---------------------------------------------------------------------------

type ConditionKey = GetCarePlanOutput["conditions"][number];

/** Map a FHIR Condition to the shared-types condition enum via SNOMED code + text. */
function conditionKey(cond: Condition): ConditionKey | undefined {
  const codings = cond.code?.coding ?? [];
  const code = codings.map((c) => c.code ?? "").join(" ");
  const text = `${cond.code?.text ?? ""} ${codings.map((c) => c.display ?? "").join(" ")}`.toLowerCase();
  // SNOMED CT codes present in the fixture, with text fallbacks.
  if (code.includes("414916001") || text.includes("obesit")) return "obesity";
  if (code.includes("44054006") || text.includes("diabet")) return "t2d";
  if (code.includes("38341003") || text.includes("hypertens")) return "hypertension";
  return undefined;
}

const DOSE_RE = /(\d+(?:\.\d+)?)\s?(mg|mcg|g|ml|units?)\b/i;
const SCHEDULE_PATTERNS: Array<[RegExp, string]> = [
  [/once weekly|weekly|per week/i, "once weekly"],
  [/twice daily|two times daily|bd\b/i, "twice daily"],
  [/three times daily|tds\b/i, "three times daily"],
  [/once daily|daily|per day|od\b/i, "once daily"],
];

function extractDose(...texts: string[]): string {
  for (const t of texts) {
    const m = t.match(DOSE_RE);
    if (m && m[1] && m[2]) return `${m[1]}${m[2].toLowerCase()}`;
  }
  return "";
}

function extractSchedule(...texts: string[]): string {
  const joined = texts.join(" ");
  for (const [re, label] of SCHEDULE_PATTERNS) {
    if (re.test(joined)) return label;
  }
  return "";
}

/** Drop trailing dose/route noise from a medication display to get a clean name. */
function extractName(medText: string): string {
  const m = medText.match(DOSE_RE);
  const base = m ? medText.slice(0, m.index).trim() : medText.trim();
  return (base || medText.trim()).replace(/[,\s]+$/, "");
}

function medicationName(med: MedicationRequest): string {
  const cc = med.medicationCodeableConcept;
  const text = cc?.text ?? cc?.coding?.[0]?.display ?? "Medication";
  return extractName(text);
}

/** Resolve a MedicationRequest's `for` label from its reasonReference conditions. */
function medicationFor(med: MedicationRequest, condByRef: Map<string, ConditionKey>): string {
  const keys: ConditionKey[] = [];
  for (const reason of med.reasonReference ?? []) {
    const ref = reason.reference;
    if (!ref) continue;
    const key = condByRef.get(ref) ?? condByRef.get(bareId(ref));
    if (key && !keys.includes(key)) keys.push(key);
  }
  return keys.join(", ");
}

function practitionerName(p: Practitioner): string {
  const n = p.name?.[0];
  if (!n) return "Care team member";
  const parts = [...(n.prefix ?? []), ...(n.given ?? []), n.family].filter(Boolean);
  return parts.join(" ").trim() || "Care team member";
}

function practitionerRole(p: Practitioner): string {
  return p.qualification?.[0]?.code?.text ?? "Clinician";
}

function parseWeek(carePlan: CarePlan | undefined): number {
  const text = `${carePlan?.title ?? ""} ${carePlan?.description ?? ""}`;
  const m = text.match(/week\s+(\d+)/i);
  return m?.[1] ? Number(m[1]) : 5;
}

function parseGoals(carePlan: CarePlan | undefined): string[] {
  // Prefer structured CarePlan.goal display, else parse the "Goals: ..." sentence.
  const desc = carePlan?.description ?? "";
  const m = desc.match(/goals?:\s*([^.]+)\.?/i);
  if (m?.[1]) {
    return m[1]
      .split(/,|;/)
      .map((g) => g.trim())
      .filter(Boolean);
  }
  return [];
}

function parseAdherence(bundle: Bundle): number {
  const obs = byType<Observation>(bundle, "Observation").find((o) => {
    const t = `${o.code?.text ?? ""} ${(o.code?.coding ?? []).map((c) => c.display ?? "").join(" ")}`;
    return /adheren/i.test(t);
  });
  const value = obs?.valueQuantity?.value;
  return typeof value === "number" ? value : DEFAULT_ADHERENCE_PCT;
}

/** Shape a patient FHIR bundle into the `get_care_plan` tool output (validated). */
export function bundleToCarePlanData(bundle: Bundle): GetCarePlanOutput {
  const conditions = byType<Condition>(bundle, "Condition");
  const meds = byType<MedicationRequest>(bundle, "MedicationRequest");
  const carePlan = byType<CarePlan>(bundle, "CarePlan")[0];
  const practitioners = byType<Practitioner>(bundle, "Practitioner");

  // Map Condition resource id -> enum key, for medication `for` resolution.
  const condByRef = new Map<string, ConditionKey>();
  const conditionKeys: ConditionKey[] = [];
  for (const cond of conditions) {
    const key = conditionKey(cond);
    if (!key) continue;
    if (!conditionKeys.includes(key)) conditionKeys.push(key);
    if (cond.id) {
      condByRef.set(cond.id, key);
      condByRef.set(`Condition/${cond.id}`, key);
    }
  }

  const medications = meds.map((med) => {
    const medText = med.medicationCodeableConcept?.text ?? "";
    const doseText = med.dosageInstruction?.[0]?.text ?? "";
    return {
      name: medicationName(med),
      dose: extractDose(doseText, medText),
      schedule: extractSchedule(doseText, medText),
      for: medicationFor(med, condByRef),
    };
  });

  const care_team = practitioners.map((p) => ({
    name: practitionerName(p),
    role: practitionerRole(p),
  }));

  const output = {
    program: "glp1_weight" as const,
    week: parseWeek(carePlan),
    conditions: conditionKeys,
    medications,
    goals: parseGoals(carePlan),
    adherence_pct: parseAdherence(bundle),
    care_team,
  };

  // Enforce the shared-types contract at the boundary.
  return GetCarePlanOutputSchema.parse(output);
}

/**
 * Primary entry point for the get_care_plan MCP tool: returns Sarah's care plan
 * shaped as GetCarePlanOutput, from fixture (default) or live Medplum.
 */
export async function getCarePlanData(patientRef: string): Promise<GetCarePlanOutput> {
  const bundle = await getPatientBundle(patientRef);
  return bundleToCarePlanData(bundle);
}
