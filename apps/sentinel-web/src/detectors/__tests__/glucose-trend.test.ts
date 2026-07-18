import { describe, expect, it } from "vitest";
import { SentinelEventSchema } from "@sentinel/shared-types";
import { detectGlucoseTrend } from "../glucose-trend.js";
import type { CgmSample, SignalWindow } from "../types.js";
import { DAY9_NOW, fullWindow, quietWindow } from "./fixtures.js";

describe("detectGlucoseTrend", () => {
  it("fires a glucose_pattern from the dawn-slope rule on day 9", () => {
    const events = detectGlucoseTrend(fullWindow, { now: DAY9_NOW });
    expect(events).toHaveLength(1);
    const [e] = events;
    expect(e!.kind).toBe("glucose_pattern");
    expect(e!.condition).toBe("t2d");
    expect(e!.source).toBe("glucose_detector");
    expect(e!.metrics?.trend).toBe("rising");
  });

  it("includes downsampled fasting series + TIR for the EvidenceChart", () => {
    const [e] = detectGlucoseTrend(fullWindow, { now: DAY9_NOW });
    expect(Array.isArray(e!.metrics?.fasting_glucose_mmol)).toBe(true);
    expect((e!.metrics?.fasting_glucose_mmol ?? []).length).toBeGreaterThan(0);
    expect(typeof e!.metrics?.time_in_range_pct).toBe("number");
    expect(e!.metrics?.window_hours).toBe(72);
  });

  it("emits a compliant, de-identified event", () => {
    const [e] = detectGlucoseTrend(fullWindow, { now: DAY9_NOW });
    expect(e!.summary.length).toBeLessThanOrEqual(280);
    expect(e!.redaction.bytes_left_device).toBe(0);
    expect(() => SentinelEventSchema.parse(e)).not.toThrow();
  });

  it("fires via the TIR-delta rule when time-in-range drops", () => {
    // Baseline days well in range; recent two days spend long stretches high.
    const days = ["2026-07-13", "2026-07-14", "2026-07-15", "2026-07-16", "2026-07-17"];
    const cgm: CgmSample[] = days.flatMap((d, di) => {
      const high = di >= 3; // last two days run high
      return [0, 2, 3, 6, 7, 10, 12, 15, 18, 21].map((h) => ({
        t: `${d}T${String(h).padStart(2, "0")}:00:00.000Z`,
        v: high ? (h >= 6 && h < 8 ? 6.5 : 12.5) : 6.0,
      }));
    });
    const events = detectGlucoseTrend(
      { cgm },
      { now: DAY9_NOW, dawn_slope_threshold: 99, dawn_slope_rise: 99 } // disable dawn rule
    );
    expect(events).toHaveLength(1);
    expect(events[0]!.kind).toBe("glucose_pattern");
  });

  it("does not fire on flat, in-range glucose", () => {
    expect(detectGlucoseTrend(quietWindow(), { now: DAY9_NOW })).toHaveLength(0);
  });

  it("returns nothing without CGM data", () => {
    const window: SignalWindow = { cgm: [] };
    expect(detectGlucoseTrend(window, { now: DAY9_NOW })).toHaveLength(0);
  });
});
