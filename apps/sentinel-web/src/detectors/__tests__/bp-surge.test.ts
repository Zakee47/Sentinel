import { describe, expect, it } from "vitest";
import { SentinelEventSchema } from "@sentinel/shared-types";
import { detectBpSurge } from "../bp-surge.js";
import type { BpReading, SignalWindow } from "../types.js";
import { DAY9_NOW, fullWindow, quietWindow } from "./fixtures.js";

describe("detectBpSurge", () => {
  it("fires a bp_pattern on the day-9 morning surge", () => {
    const events = detectBpSurge(fullWindow, { now: DAY9_NOW });
    expect(events).toHaveLength(1);
    const [e] = events;
    expect(e!.kind).toBe("bp_pattern");
    expect(e!.condition).toBe("hypertension");
    expect(e!.severity).toBe("attention");
    expect(e!.source).toBe("bp_detector");
    expect(e!.metrics?.trend).toBe("rising");
  });

  it("attaches the last N morning readings as metrics.bp_mornings", () => {
    const [e] = detectBpSurge(fullWindow, { now: DAY9_NOW });
    const mornings = e!.metrics?.bp_mornings ?? [];
    expect(mornings).toHaveLength(3);
    expect(mornings.every((m) => m.systolic >= 150)).toBe(true);
    expect(mornings[mornings.length - 1]).toEqual({ systolic: 151, diastolic: 96 });
  });

  it("emits a de-identified summary <= 280 chars and the zero-egress proof field", () => {
    const [e] = detectBpSurge(fullWindow, { now: DAY9_NOW });
    expect(e!.summary.length).toBeLessThanOrEqual(280);
    expect(e!.summary).not.toMatch(/sarah/i);
    expect(e!.redaction.bytes_left_device).toBe(0);
    expect(e!.redaction.pii_types_removed).toEqual([]);
  });

  it("parses against SentinelEventSchema", () => {
    const [e] = detectBpSurge(fullWindow, { now: DAY9_NOW });
    expect(() => SentinelEventSchema.parse(e)).not.toThrow();
  });

  it("fires via the rise rule even when readings stay below the absolute threshold", () => {
    const mornings: BpReading[] = [
      { t: "2026-07-12T07:30:00Z", context: "morning", systolic: 130, diastolic: 82 },
      { t: "2026-07-13T07:30:00Z", context: "morning", systolic: 131, diastolic: 82 },
      { t: "2026-07-14T07:30:00Z", context: "morning", systolic: 129, diastolic: 81 },
      { t: "2026-07-15T07:30:00Z", context: "morning", systolic: 145, diastolic: 90 },
      { t: "2026-07-16T07:30:00Z", context: "morning", systolic: 146, diastolic: 91 },
      { t: "2026-07-17T07:30:00Z", context: "morning", systolic: 147, diastolic: 92 },
    ];
    const window: SignalWindow = { bp: mornings };
    const events = detectBpSurge(window, { now: DAY9_NOW });
    expect(events).toHaveLength(1);
    expect(events[0]!.kind).toBe("bp_pattern");
  });

  it("does not fire on quiet, in-range mornings", () => {
    expect(detectBpSurge(quietWindow(), { now: DAY9_NOW })).toHaveLength(0);
  });

  it("does not fire on a single high reading", () => {
    const window: SignalWindow = {
      bp: [
        { t: "2026-07-15T07:30:00Z", context: "morning", systolic: 138, diastolic: 86 },
        { t: "2026-07-16T07:30:00Z", context: "morning", systolic: 137, diastolic: 85 },
        { t: "2026-07-17T07:30:00Z", context: "morning", systolic: 158, diastolic: 96 },
      ],
    };
    expect(detectBpSurge(window, { now: DAY9_NOW })).toHaveLength(0);
  });

  it("ignores high evening readings (morning-only rule)", () => {
    const window: SignalWindow = {
      bp: [
        { t: "2026-07-15T20:00:00Z", context: "evening", systolic: 160, diastolic: 98 },
        { t: "2026-07-16T20:00:00Z", context: "evening", systolic: 161, diastolic: 99 },
        { t: "2026-07-17T20:00:00Z", context: "evening", systolic: 162, diastolic: 99 },
      ],
    };
    expect(detectBpSurge(window, { now: DAY9_NOW })).toHaveLength(0);
  });
});
