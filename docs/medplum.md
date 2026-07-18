# Medplum FHIR integration (Workstream A2)

Typed data-access for Sarah's patient record, feeding the `get_care_plan` MCP
tool. Env-switchable between a **static FHIR fixture (default)** and a **live
Medplum project**. The demo runs with zero credentials.

- Module: [`apps/sentinel-server/src/integrations/medplum.ts`](../apps/sentinel-server/src/integrations/medplum.ts)
- Tests: `apps/sentinel-server/src/integrations/medplum.test.ts` (fixture mode)
- Seed script: [`scripts/seed-medplum.mjs`](../scripts/seed-medplum.mjs)
- Fixture: [`fixtures/sarah.fhir.json`](../fixtures/sarah.fhir.json)

## Modes

| `USE_FIXTURE` | Source | Credentials |
|---------------|--------|-------------|
| unset / `1` / `true` (**default**) | `fixtures/sarah.fhir.json` | none |
| `0` / `false` | live Medplum (`@medplum/core`) | `MEDPLUM_CLIENT_ID`, `MEDPLUM_CLIENT_SECRET`, optional `MEDPLUM_BASE_URL` |

Both modes converge on a single FHIR R4 `Bundle`, shaped by `bundleToCarePlanData`
into the shared-types `GetCarePlanOutput` — the output is validated against the
zod schema at the boundary, so callers always get a contract-valid object.

## Public API

```ts
import {
  getCarePlanData,   // (patient_ref) => Promise<GetCarePlanOutput>  ← get_care_plan tool
  getPatient,        // (patient_ref) => Promise<Patient>            (FHIR Patient)
  getPatientBundle,  // (patient_ref) => Promise<Bundle>             (raw $everything)
  bundleToCarePlanData, // (Bundle) => GetCarePlanOutput             (pure, testable)
  loadFixtureBundle, // () => Bundle
  useFixture,        // () => boolean
} from "./integrations/medplum.js";
```

The MCP server (owned by a parallel workstream) imports `getCarePlanData` /
`getPatient` directly; this module does not touch `apps/sentinel-server/src/index.ts`.

## FHIR → GetCarePlanOutput mapping

| Output field | Derived from |
|--------------|--------------|
| `program` | fixed `"glp1_weight"` (the eMed programme) |
| `week` | `CarePlan.title/description` regex `week (\d+)` → `5` |
| `conditions` | `Condition` SNOMED codes (obesity `414916001`, T2D `44054006`, hypertension `38341003`) with text fallback |
| `medications[]` | `MedicationRequest` — `name` (display minus dose noise), `dose` (regex `\d+ mg…`), `schedule` (once/twice daily, weekly), `for` (mapped from `reasonReference` conditions) |
| `goals` | parsed from the `Goals: …` clause of `CarePlan.description` |
| `adherence_pct` | an `Observation` whose code text matches `/adheren/i`, else the documented default `90` |
| `care_team[]` | `Practitioner` resources (name incl. prefix/given/family + qualification role) |

### Note on `adherence_pct`

Adherence is a computed programme metric, not a native FHIR field. The fixture
bundle has no adherence resource, so the module falls back to the eMed programme
baseline (`90`, PRD §1). To override, add an `Observation` with a percent
`valueQuantity` and a code text containing "adherence" to the bundle/project.

## Live mode & seeding (untested — no sandbox credentials this session)

The `@medplum/core` client is imported lazily (it references `WebSocket` at module
load, which is not global in Node 20) so the default fixture path has zero runtime
deps. Live-mode calls follow the Medplum docs but were **not** exercised against a
real sandbox — verify before relying on them for the demo.

Seed Sarah into a Medplum project:

```bash
MEDPLUM_CLIENT_ID=...  MEDPLUM_CLIENT_SECRET=...  \
  node scripts/seed-medplum.mjs      # optional MEDPLUM_BASE_URL, default https://api.medplum.com/
```

The script turns the fixture's `collection` bundle into an idempotent
`transaction` bundle (PUT by `Type/id`) and posts it via `executeBatch`. Then run
the server with `USE_FIXTURE=0` and the same credentials.

## Tests

```bash
pnpm --filter sentinel-server test   # or: pnpm test
```

Fixture-mode coverage: default-on `useFixture`, bundle has exactly 3 conditions +
3 medications, `getCarePlanData` parses against the zod schema and returns the
exact shape (program, week 5, all three conditions, Mounjaro 5mg once weekly for
obesity+t2d, ramipril 5mg for hypertension, care team incl. Dr Patel), the
adherence Observation override, and `getPatient` ref resolution.
