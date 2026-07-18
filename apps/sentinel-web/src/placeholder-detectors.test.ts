import { describe, it, expect } from "vitest";
import { SentinelEventSchema } from "@sentinel/shared-types";
import { createSimulator } from "./signal-simulator.js";
import { placeholderDetectors } from "./placeholder-detectors.js";
import type { SignalDataset } from "./signals.js";
import signalsJson from "../../../fixtures/sarah-signals-9d.json";

const dataset = signalsJson as unknown as SignalDataset;

function windowAtEnd() {
  const sim = createSimulator(dataset, {
    now: () => 0,
    schedule: () => 0,
    cancel: () => {},
  });
  let frame = null as ReturnType<typeof captureFrame> | null;
  function captureFrame(f: Parameters<Parameters<typeof sim.subscribe>[0]>[0]) {
    return f;
  }
  sim.subscribe((f) => {
    frame = f;
  });
  sim.setSpeed("instant");
  sim.play();
  if (!frame) throw new Error("no frame emitted");
  return frame;
}

describe("placeholder detectors", () => {
  const frame = windowAtEnd();
  const ctx = { patient_ref: dataset.patient_ref, now: frame.now };
  const events = placeholderDetectors.flatMap((d) => d(frame.window, ctx));

  it("fires all three demo detectors at day 9", () => {
    const kinds = events.map((e) => e.kind);
    expect(kinds).toContain("bp_pattern");
    expect(kinds).toContain("glucose_pattern");
    expect(kinds).toContain("disengagement_pattern");
  });

  it("emits only schema-valid SentinelEvents (PRD §5.1)", () => {
    expect(events.length).toBeGreaterThan(0);
    for (const e of events) {
      expect(() => SentinelEventSchema.parse(e)).not.toThrow();
    }
  });

  it("every event proves 0 bytes left the device", () => {
    for (const e of events) {
      expect(e.redaction.bytes_left_device).toBe(0);
    }
  });

  it("maps each detector to its condition/act", () => {
    const byKind = Object.fromEntries(events.map((e) => [e.kind, e]));
    expect(byKind.bp_pattern!.condition).toBe("hypertension");
    expect(byKind.glucose_pattern!.condition).toBe("t2d");
    expect(byKind.disengagement_pattern!.condition).toBe("glp1_program");
  });

  it("is pure — stable ids across repeated evaluation", () => {
    const again = placeholderDetectors.flatMap((d) => d(frame.window, ctx));
    expect(again.map((e) => e.id).sort()).toEqual(
      events.map((e) => e.id).sort(),
    );
  });
});
