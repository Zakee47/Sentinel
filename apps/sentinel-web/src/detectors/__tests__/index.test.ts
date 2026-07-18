import { describe, expect, it } from "vitest";
import { SentinelEventSchema } from "@sentinel/shared-types";
import { runDetectors } from "../index.js";
import type { SignalWindow, TimedEntity } from "../types.js";
import { DAY9_NOW, fullWindow, quietWindow } from "./fixtures.js";

const HEADACHE: TimedEntity[] = [
  { text: "queasy", label: "SYMPTOM", score: 0.95, span: [5, 11], observed_at: DAY9_NOW },
  { text: "head thumpy", label: "SYMPTOM", score: 0.9, span: [40, 51], observed_at: DAY9_NOW },
];

describe("runDetectors — day-9 integration", () => {
  it("fires bp_pattern + glucose_pattern + disengagement_pattern on the day-9 fixture", () => {
    const events = runDetectors(fullWindow, { now: DAY9_NOW });
    const kinds = new Set(events.map((e) => e.kind));
    expect(kinds.has("bp_pattern")).toBe(true);
    expect(kinds.has("glucose_pattern")).toBe(true);
    expect(kinds.has("disengagement_pattern")).toBe(true);
  });

  it("every emitted event parses against SentinelEventSchema", () => {
    const events = runDetectors(fullWindow, { now: DAY9_NOW });
    expect(events.length).toBeGreaterThanOrEqual(3);
    for (const e of events) expect(() => SentinelEventSchema.parse(e)).not.toThrow();
  });

  it("mints unique, referenceable event ids across detectors", () => {
    const events = runDetectors(fullWindow, { now: DAY9_NOW });
    const ids = events.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("correlates bp_pattern with a co-occurring headache SYMPTOM (Act 2->3 thread)", () => {
    const window: SignalWindow = { ...fullWindow, entities: HEADACHE };
    const events = runDetectors(window, { now: DAY9_NOW });
    const bp = events.find((e) => e.kind === "bp_pattern");
    const se = events.find((e) => e.kind === "side_effect");
    expect(bp).toBeDefined();
    expect(se).toBeDefined();
    expect(bp!.correlated_event_ids).toContain(se!.id);
    expect(se!.correlated_event_ids).toContain(bp!.id);
  });

  it("does not correlate when the headache symptom is outside the 24h window", () => {
    const stale: TimedEntity[] = [
      { text: "head thumpy", label: "SYMPTOM", score: 0.9, span: [0, 11], observed_at: "2026-07-10T09:00:00.000Z" },
    ];
    const window: SignalWindow = { ...fullWindow, entities: stale };
    const events = runDetectors(window, { now: DAY9_NOW });
    const bp = events.find((e) => e.kind === "bp_pattern");
    const se = events.find((e) => e.kind === "side_effect");
    expect(bp!.correlated_event_ids ?? []).not.toContain(se!.id);
  });

  it("emits no events on a quiet window", () => {
    expect(runDetectors(quietWindow(), { now: DAY9_NOW })).toHaveLength(0);
  });
});
