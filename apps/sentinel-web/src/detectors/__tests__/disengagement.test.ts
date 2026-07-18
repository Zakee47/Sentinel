import { describe, expect, it } from "vitest";
import { SentinelEventSchema } from "@sentinel/shared-types";
import { detectDisengagement } from "../disengagement.js";
import type { SignalWindow, TimedEntity } from "../types.js";
import { DAY9_NOW, fullWindow, quietWindow } from "./fixtures.js";

const kinds = (w: SignalWindow, now = DAY9_NOW) =>
  detectDisengagement(w, { now }).map((e) => e.kind);

describe("detectDisengagement", () => {
  it("fires a disengagement_pattern (engagement fade) on day 9", () => {
    const events = detectDisengagement(fullWindow, { now: DAY9_NOW });
    const fade = events.find((e) => e.kind === "disengagement_pattern");
    expect(fade).toBeDefined();
    expect(fade!.condition).toBe("glp1_program");
    expect(fade!.metrics?.trend).toBe("falling");
    expect(fade!.metrics?.days_since_last_log).toBeGreaterThanOrEqual(3);
  });

  it("fires an adherence_gap for the unconfirmed week-5 injection", () => {
    const events = detectDisengagement(fullWindow, { now: DAY9_NOW });
    const gap = events.find((e) => e.kind === "adherence_gap");
    expect(gap).toBeDefined();
    expect(gap!.metrics?.dose_confirmed).toBe(false);
  });

  it("all emitted events parse and are de-identified", () => {
    const events = detectDisengagement(fullWindow, { now: DAY9_NOW });
    expect(events.length).toBeGreaterThan(0);
    for (const e of events) {
      expect(e.summary.length).toBeLessThanOrEqual(280);
      expect(e.redaction.bytes_left_device).toBe(0);
      expect(() => SentinelEventSchema.parse(e)).not.toThrow();
    }
  });

  it("grades voice-note SYMPTOM entities into a side_effect event", () => {
    const entities: TimedEntity[] = [
      { text: "queasy most evenings", label: "SYMPTOM", score: 0.95, span: [5, 25], observed_at: DAY9_NOW },
      { text: "head thumpy", label: "SYMPTOM", score: 0.9, span: [40, 51], observed_at: DAY9_NOW },
    ];
    const events = detectDisengagement({ entities }, { now: DAY9_NOW });
    const se = events.find((e) => e.kind === "side_effect");
    expect(se).toBeDefined();
    expect(se!.severity).toBe("attention"); // "most" -> moderate
    expect(se!.entities).toHaveLength(2);
  });

  it("escalates a severe symptom to urgent severity", () => {
    const entities: TimedEntity[] = [
      { text: "vomiting all day", label: "SYMPTOM", score: 0.97, span: [0, 16], observed_at: DAY9_NOW },
    ];
    const [se] = detectDisengagement({ entities }, { now: DAY9_NOW });
    expect(se!.kind).toBe("side_effect");
    expect(se!.severity).toBe("urgent");
  });

  it("does not fire adherence_gap while still inside the grace window", () => {
    const window: SignalWindow = {
      dose_log: [
        { t: "2026-07-17T06:00:00.000Z", medication: "tirzepatide", dose: "5mg", confirmed: false },
      ],
    };
    // now is only 3h after the dose window — inside the 24h grace period.
    expect(kinds(window, "2026-07-17T09:00:00.000Z")).not.toContain("adherence_gap");
  });

  it("requires BOTH weight gap AND activity drop for engagement fade", () => {
    // Weight gap present, but activity is steady -> no fade.
    const window: SignalWindow = {
      weight: [{ t: "2026-07-10T07:45:00.000Z", v: 92 }],
      activity: ["2026-07-13", "2026-07-14", "2026-07-15", "2026-07-16", "2026-07-17"].map((d) => ({
        t: `${d}T23:59:00.000Z`,
        steps: 8000,
      })),
    };
    expect(kinds(window)).not.toContain("disengagement_pattern");
  });

  it("does not fire on a quiet, engaged window", () => {
    expect(detectDisengagement(quietWindow(), { now: DAY9_NOW })).toHaveLength(0);
  });
});
