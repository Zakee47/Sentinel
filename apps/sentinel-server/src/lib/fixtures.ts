import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CardSpecSchema, type CardSpec } from "@sentinel/shared-types";

const __dirname = dirname(fileURLToPath(import.meta.url));

// fixtures/ lives at the monorepo root, two levels above apps/sentinel-server.
export const FIXTURES_DIR =
  process.env.FIXTURES_DIR ?? join(__dirname, "..", "..", "..", "..", "fixtures");

export const loadFixture = <T = unknown>(rel: string): T =>
  JSON.parse(readFileSync(join(FIXTURES_DIR, rel), "utf8")) as T;

// ---- FHIR bundle (fixtures/sarah.fhir.json — USE_FIXTURE=1 path; Medplum is
// owned by another workstream and swapped in behind the same accessors) ----

export interface FhirBundle {
  resourceType: "Bundle";
  entry: { resource: Record<string, unknown> & { resourceType: string } }[];
}

export const loadFhirBundle = (): FhirBundle => loadFixture<FhirBundle>("sarah.fhir.json");

// ---- 9-day aligned signal series (fixtures/sarah-signals-9d.json) ----

export interface SignalsFixture {
  patient_ref: string;
  start: string;
  days: number;
  series: {
    bp: {
      t: string;
      context: "morning" | "evening";
      systolic: number;
      diastolic: number;
      heart_rate: number;
    }[];
    cgm: { t: string; v: number }[];
    weight: { t: string; v: number }[];
    dose_log: {
      t: string;
      medication: string;
      dose: string;
      confirmed: boolean;
      note?: string;
    }[];
    activity: { t: string; steps: number }[];
  };
}

export const loadSignals = (): SignalsFixture =>
  loadFixture<SignalsFixture>("sarah-signals-9d.json");

// ---- Canned CardSpecs (fixtures/cards/*.json) ----

export type CardState = "steady" | "attention" | "attention-in-claude" | "resolved";

export const loadCards = (): Record<CardState, CardSpec> => ({
  steady: CardSpecSchema.parse(loadFixture("cards/steady.json")),
  attention: CardSpecSchema.parse(loadFixture("cards/attention.json")),
  "attention-in-claude": CardSpecSchema.parse(loadFixture("cards/attention-in-claude.json")),
  resolved: CardSpecSchema.parse(loadFixture("cards/resolved.json")),
});
