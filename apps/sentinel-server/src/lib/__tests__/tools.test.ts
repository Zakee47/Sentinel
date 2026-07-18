import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  GetCarePlanOutputSchema,
  InterpretBiomarkersOutputSchema,
  OrderTestKitOutputSchema,
  RequestTitrationOutputSchema,
  EscalateToClinicianOutputSchema,
  type SentinelEvent,
} from "@sentinel/shared-types";
import { AuditLog } from "../audit.js";
import { QueueStore } from "../queue-store.js";
import {
  getCarePlan,
  interpretBiomarkers,
  orderTestKit,
  requestTitration,
  escalateToClinician,
  downsample,
  type ToolDeps,
} from "../tools.js";

const PATIENT = "pat_sarah_001";

function freshDeps(): ToolDeps & { dir: string } {
  const dir = mkdtempSync(join(tmpdir(), "sentinel-test-"));
  const events: SentinelEvent[] = [];
  return {
    dir,
    queue: new QueueStore(join(dir, "queue.json")),
    audit: new AuditLog(join(dir, "audit.log.json")),
    events,
    caller: "test",
  };
}

describe("get_care_plan", () => {
  it("returns a schema-valid care plan derived from the FHIR fixture", () => {
    const plan = GetCarePlanOutputSchema.parse(getCarePlan({ patient_ref: PATIENT }));
    expect(plan.program).toBe("glp1_weight");
    expect(plan.conditions).toEqual(
      expect.arrayContaining(["obesity", "t2d", "hypertension"])
    );
    expect(plan.medications.length).toBeGreaterThanOrEqual(3);
    const names = plan.medications.map((m) => m.name.toLowerCase()).join(" ");
    expect(names).toMatch(/tirzepatide|mounjaro/);
    expect(names).toMatch(/metformin/);
    expect(names).toMatch(/ramipril/);
    expect(plan.adherence_pct).toBeGreaterThan(0);
    expect(plan.adherence_pct).toBeLessThanOrEqual(100);
  });
});

describe("interpret_biomarkers", () => {
  it("returns a schema-valid interpretation with downsampled charts", () => {
    const out = InterpretBiomarkersOutputSchema.parse(
      interpretBiomarkers({ patient_ref: PATIENT })
    );
    expect(out.confidence).toBe("clear");
    // charts must be downsampled: CGM raw is 5-min interval (>800 points per 72h)
    for (const chart of out.charts) {
      expect(chart.points.length).toBeLessThanOrEqual(48);
      expect(chart.points.length).toBeGreaterThan(0);
    }
    expect(out.charts.map((c) => c.metric)).toEqual(
      expect.arrayContaining(["glucose_mmol", "bp_systolic", "weight_kg"])
    );
  });

  it("flags the demo patterns (bp surge, dawn glucose, disengagement)", () => {
    const out = interpretBiomarkers({ patient_ref: PATIENT, window_hours: 72 });
    expect(out.flags).toEqual(
      expect.arrayContaining(["bp_pattern", "glucose_pattern", "disengagement_pattern"])
    );
  });

  it("respects the focus filter", () => {
    const out = interpretBiomarkers({ patient_ref: PATIENT, focus: "glucose" });
    expect(out.charts.map((c) => c.metric)).toEqual(["glucose_mmol"]);
  });
});

describe("downsample", () => {
  it("keeps short series intact and buckets long ones", () => {
    const short = [{ t: "a", v: 1 }, { t: "b", v: 2 }];
    expect(downsample(short, 48)).toEqual(short);
    const long = Array.from({ length: 500 }, (_, i) => ({ t: String(i), v: i }));
    expect(downsample(long, 48).length).toBeLessThanOrEqual(48);
  });
});

describe("ACTION tools (gated — PRD §3.3 rule 5)", () => {
  let deps: ReturnType<typeof freshDeps>;
  beforeEach(() => {
    deps = freshDeps();
  });

  it("order_test_kit returns pending_clinician_review, queues, and audits", () => {
    const out = OrderTestKitOutputSchema.parse(
      orderTestKit(
        { patient_ref: PATIENT, kit_type: "hba1c", reason: "confirm HbA1c trend" },
        deps
      )
    );
    expect(out.status).toBe("pending_clinician_review");
    const item = deps.queue.get(out.request_id);
    expect(item?.status).toBe("pending");
    expect(item?.origin).toBe("mcp_tool");
    expect(item?.request.tool).toBe("order_test_kit");
    const audit = deps.audit.read();
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ tool: "order_test_kit", caller: "test" });
    expect(audit[0].input_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("request_titration returns pending_clinician_review with current/proposed dose", () => {
    const out = RequestTitrationOutputSchema.parse(
      requestTitration(
        {
          patient_ref: PATIENT,
          direction: "hold",
          rationale: "week-5 nausea + BP surge",
          evidence_event_ids: [],
        },
        deps
      )
    );
    expect(out.status).toBe("pending_clinician_review");
    expect(out.proposed).toContain("hold");
    expect(deps.queue.get(out.request_id)?.status).toBe("pending");
  });

  it("escalate_to_clinician returns queued and maps urgency to response time", () => {
    const routine = EscalateToClinicianOutputSchema.parse(
      escalateToClinician(
        { patient_ref: PATIENT, message: "nausea question", attach_events: [], urgency: "routine" },
        deps
      )
    );
    expect(routine.status).toBe("queued");
    expect(routine.expected_response).toBe("within 24h");
    const urgent = escalateToClinician(
      { patient_ref: PATIENT, message: "chest tightness", attach_events: [], urgency: "urgent" },
      deps
    );
    expect(urgent.expected_response).toBe("within 4h");
  });

  it("never returns an executed/success status from any action tool", () => {
    const outputs = [
      orderTestKit({ patient_ref: PATIENT, kit_type: "lipid", reason: "r" }, deps),
      requestTitration(
        { patient_ref: PATIENT, direction: "decrease", rationale: "r", evidence_event_ids: [] },
        deps
      ),
      escalateToClinician(
        { patient_ref: PATIENT, message: "m", attach_events: [], urgency: "soon" },
        deps
      ),
    ] as { status: string }[];
    for (const out of outputs) {
      expect(["pending_clinician_review", "queued"]).toContain(out.status);
    }
  });

  it("persists queue items to disk and reloads them", () => {
    const out = orderTestKit(
      { patient_ref: PATIENT, kit_type: "bp_monitoring_7d", reason: "morning surge" },
      deps
    );
    const path = join(deps.dir, "queue.json");
    const onDisk = JSON.parse(readFileSync(path, "utf8")) as { id: string }[];
    expect(onDisk.some((i) => i.id === out.request_id)).toBe(true);
    const reloaded = new QueueStore(path);
    expect(reloaded.get(out.request_id)?.request.tool).toBe("order_test_kit");
  });
});
