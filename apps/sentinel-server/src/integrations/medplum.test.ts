import { beforeEach, describe, expect, it } from "vitest";
import { GetCarePlanOutputSchema } from "@sentinel/shared-types";
import {
  bundleToCarePlanData,
  getCarePlanData,
  getPatient,
  loadFixtureBundle,
  useFixture,
} from "./medplum.js";

// All tests run in fixture mode (no Medplum credentials in CI / this session).
beforeEach(() => {
  delete process.env.USE_FIXTURE;
});

describe("useFixture", () => {
  it("defaults to true when USE_FIXTURE is unset", () => {
    delete process.env.USE_FIXTURE;
    expect(useFixture()).toBe(true);
  });

  it("is true for USE_FIXTURE=1 and false for 0/false", () => {
    process.env.USE_FIXTURE = "1";
    expect(useFixture()).toBe(true);
    process.env.USE_FIXTURE = "0";
    expect(useFixture()).toBe(false);
    process.env.USE_FIXTURE = "false";
    expect(useFixture()).toBe(false);
  });
});

describe("fixture bundle integrity", () => {
  it("contains exactly 3 conditions and 3 medications", () => {
    const bundle = loadFixtureBundle();
    const rs = (bundle.entry ?? []).map((e) => e.resource);
    const conditions = rs.filter((r) => r?.resourceType === "Condition");
    const meds = rs.filter((r) => r?.resourceType === "MedicationRequest");
    expect(conditions).toHaveLength(3);
    expect(meds).toHaveLength(3);
  });
});

describe("getCarePlanData (fixture mode)", () => {
  it("returns output that parses against the GetCarePlanOutput zod schema", async () => {
    const plan = await getCarePlanData("pat_sarah_001");
    expect(() => GetCarePlanOutputSchema.parse(plan)).not.toThrow();
  });

  it("returns the exact care-plan shape (program, week, all three conditions)", async () => {
    const plan = await getCarePlanData("pat_sarah_001");
    expect(plan.program).toBe("glp1_weight");
    expect(plan.week).toBe(5);
    expect([...plan.conditions].sort()).toEqual(["hypertension", "obesity", "t2d"]);
    expect(typeof plan.adherence_pct).toBe("number");
  });

  it("includes Mounjaro 5mg weekly + metformin + ramipril 5mg", async () => {
    const plan = await getCarePlanData("pat_sarah_001");
    const names = plan.medications.map((m) => m.name.toLowerCase());
    expect(names.some((n) => n.includes("mounjaro"))).toBe(true);
    expect(names.some((n) => n.includes("metformin"))).toBe(true);
    expect(names.some((n) => n.includes("ramipril"))).toBe(true);

    const mounjaro = plan.medications.find((m) => m.name.toLowerCase().includes("mounjaro"));
    expect(mounjaro?.dose).toBe("5mg");
    expect(mounjaro?.schedule).toBe("once weekly");
    // Tirzepatide is prescribed for both obesity and T2D.
    expect(mounjaro?.for).toContain("obesity");
    expect(mounjaro?.for).toContain("t2d");

    const ramipril = plan.medications.find((m) => m.name.toLowerCase().includes("ramipril"));
    expect(ramipril?.dose).toBe("5mg");
    expect(ramipril?.for).toBe("hypertension");
  });

  it("has goals and a care team including Dr Patel", async () => {
    const plan = await getCarePlanData("pat_sarah_001");
    expect(plan.goals.length).toBeGreaterThan(0);
    expect(plan.care_team.some((c) => c.name.includes("Patel"))).toBe(true);
  });
});

describe("bundleToCarePlanData", () => {
  it("sources adherence_pct from an adherence Observation when present", () => {
    const bundle = loadFixtureBundle();
    bundle.entry = [
      ...(bundle.entry ?? []),
      {
        resource: {
          resourceType: "Observation",
          status: "final",
          code: { text: "Programme adherence" },
          valueQuantity: { value: 83, unit: "%" },
        },
      },
    ];
    expect(bundleToCarePlanData(bundle).adherence_pct).toBe(83);
  });

  it("falls back to the programme baseline when no adherence Observation exists", () => {
    expect(bundleToCarePlanData(loadFixtureBundle()).adherence_pct).toBe(90);
  });
});

describe("getPatient (fixture mode)", () => {
  it("resolves Sarah by patient_ref, with or without the Patient/ prefix", async () => {
    const bare = await getPatient("pat_sarah_001");
    const prefixed = await getPatient("Patient/pat_sarah_001");
    expect(bare.id).toBe("pat_sarah_001");
    expect(prefixed.id).toBe("pat_sarah_001");
    expect(bare.name?.[0]?.given?.[0]).toBe("Sarah");
    expect(bare.name?.[0]?.family).toBe("Mitchell");
  });
});
