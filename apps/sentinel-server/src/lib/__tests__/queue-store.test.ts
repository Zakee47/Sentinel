import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { QueueItem } from "@sentinel/shared-types";
import { QueueStore } from "../queue-store.js";

const item = (id: string): QueueItem => ({
  id,
  created_at: new Date().toISOString(),
  patient_ref: "pat_sarah_001",
  patient_display: "Sarah Mitchell",
  origin: "mcp_tool",
  request: {
    tool: "request_titration",
    // Composite item: one approval covering titration-hold + kit + BP focus
    input: {
      actions: [
        { tool: "request_titration", direction: "hold" },
        { tool: "order_test_kit", kit_type: "hba1c" },
        { tool: "order_test_kit", kit_type: "bp_monitoring_7d" },
      ],
    },
  },
  evidence: { events: [], charts: [] },
  draft_summary: "Hold at 5mg 2 extra weeks + HbA1c kit + 7-day BP focus.",
  status: "pending",
});

describe("QueueStore", () => {
  it("creates, gets, lists, patches and persists composite items", () => {
    const path = join(mkdtempSync(join(tmpdir(), "queue-test-")), "queue.json");
    const store = new QueueStore(path);
    store.create(item("q_1"));
    expect(store.list()).toHaveLength(1);

    const patched = store.patch("q_1", {
      status: "approved",
      clinician_note: "Agreed — slow the escalation.",
      resolved_at: new Date().toISOString(),
    });
    expect(patched?.status).toBe("approved");

    // reload from disk
    const reloaded = new QueueStore(path);
    expect(reloaded.get("q_1")?.clinician_note).toBe("Agreed — slow the escalation.");
    const input = reloaded.get("q_1")?.request.input as { actions: unknown[] };
    expect(input.actions).toHaveLength(3);
  });

  it("rejects invalid patches", () => {
    const path = join(mkdtempSync(join(tmpdir(), "queue-test-")), "queue.json");
    const store = new QueueStore(path);
    store.create(item("q_2"));
    expect(() => store.patch("q_2", { status: "shipped" as never })).toThrow();
  });

  it("returns undefined for unknown ids", () => {
    const path = join(mkdtempSync(join(tmpdir(), "queue-test-")), "queue.json");
    const store = new QueueStore(path);
    expect(store.get("missing")).toBeUndefined();
    expect(store.patch("missing", { status: "approved" })).toBeUndefined();
  });
});
