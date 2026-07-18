import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { QueueItemSchema, type QueueItem } from "@sentinel/shared-types";
import {
  timeDomain,
  xScale,
  valueRange,
  renderEvidenceChart,
} from "./evidence-chart.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixturePath = join(
  __dirname, "..", "..", "..", "..", "fixtures", "queue", "composite-act3.json"
);

const item: QueueItem = QueueItemSchema.parse(
  JSON.parse(readFileSync(fixturePath, "utf8"))
);

describe("composite Act-3 queue fixture", () => {
  it("validates against QueueItemSchema and is pending", () => {
    expect(item.status).toBe("pending");
    expect(item.patient_ref).toBe("pat_sarah_001");
  });

  it("is composite: bundles titration-hold + kit + BP focus", () => {
    const bundle = item.request.input.bundle as { tool: string }[];
    expect(bundle.length).toBe(3);
    expect(bundle.map((b) => b.tool)).toEqual([
      "request_titration",
      "order_test_kit",
      "order_test_kit",
    ]);
  });

  it("carries all three lanes of chart evidence plus events", () => {
    const metrics = item.evidence.charts.map((c) => c.metric).sort();
    expect(metrics).toEqual(["bp_systolic", "glucose_mmol", "weight_kg"]);
    const kinds = item.evidence.events.map((e) => e.kind);
    expect(kinds).toContain("bp_pattern");
    expect(kinds).toContain("glucose_pattern");
    expect(kinds).toContain("disengagement_pattern");
  });
});

describe("EvidenceChart", () => {
  it("computes a shared time domain across all charts and events", () => {
    const [min, max] = timeDomain(item.evidence.charts, item.evidence.events);
    expect(min).toBeLessThan(max);
    for (const c of item.evidence.charts) {
      for (const p of c.points) {
        const t = Date.parse(p.t);
        expect(t).toBeGreaterThanOrEqual(min);
        expect(t).toBeLessThanOrEqual(max);
      }
    }
    for (const e of item.evidence.events) {
      const t = Date.parse(e.created_at);
      expect(t).toBeGreaterThanOrEqual(min);
      expect(t).toBeLessThanOrEqual(max);
    }
  });

  it("maps time linearly onto the shared x axis", () => {
    const domain: [number, number] = [
      Date.parse("2026-07-09T00:00:00.000Z"),
      Date.parse("2026-07-18T00:00:00.000Z"),
    ];
    expect(xScale("2026-07-09T00:00:00.000Z", domain, 50, 900)).toBe(50);
    expect(xScale("2026-07-18T00:00:00.000Z", domain, 50, 900)).toBe(950);
    expect(xScale("2026-07-13T12:00:00.000Z", domain, 50, 900)).toBe(500);
  });

  it("pads value ranges", () => {
    const [lo, hi] = valueRange([
      { t: "a", v: 100 },
      { t: "b", v: 200 },
    ]);
    expect(lo).toBeLessThan(100);
    expect(hi).toBeGreaterThan(200);
  });

  it("renders three lanes with event annotations, using tokens only", () => {
    const svg = renderEvidenceChart(item.evidence);
    expect(svg).toContain("BP mornings");
    expect(svg).toContain("Glucose");
    expect(svg).toContain("Weight / adherence");
    // every event pinned as an annotation line
    const pins = svg.match(/stroke-dasharray="4 3"/g) ?? [];
    expect(pins.length).toBe(item.evidence.events.length);
    // no hardcoded hex colors — CSS variables only
    expect(svg).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
    expect(svg).toContain("var(--em-primary)");
    expect(svg).toContain("var(--em-accent)");
  });
});
