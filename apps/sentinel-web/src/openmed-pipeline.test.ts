import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { SentinelEventSchema, type SentinelEvent } from "@sentinel/shared-types";
import { analyze, resetPipelineSession } from "./openmed-pipeline";

const FIXTURES = join(__dirname, "..", "..", "..", "fixtures");
const transcript = readFileSync(join(FIXTURES, "voice-note-transcript.txt"), "utf8").trim();
const piiFixture = JSON.parse(readFileSync(join(FIXTURES, "pii-test-strings.json"), "utf8")) as {
  pii: string[];
  test_texts: string[];
};

beforeEach(() => resetPipelineSession());

describe("openmed-pipeline analyze() — Act 2 voice note", () => {
  it("highlights queasy, pen, jab as required by the demo script", async () => {
    const { entities } = await analyze(transcript);
    const find = (text: string) =>
      entities.find((e) => e.text.toLowerCase().includes(text));
    expect(find("queasy")?.label).toBe("SYMPTOM");
    expect(find("pen")?.label).toBe("DRUG");
    expect(find("jab")?.label).toBe("DRUG");
  });

  it("captures the head-thumpy symptom (BP correlation hook)", async () => {
    const { entities } = await analyze(transcript);
    const thumpy = entities.find(
      (e) => e.label === "SYMPTOM" && /head|thumpy/i.test(e.text),
    );
    expect(thumpy).toBeDefined();
    expect(thumpy!.text.toLowerCase()).toContain("thumpy");
  });

  it("emits valid Entity shapes with spans into redactedText", async () => {
    const { entities, redactedText } = await analyze(transcript);
    for (const e of entities) {
      expect(e.score).toBeGreaterThan(0);
      expect(redactedText.slice(e.span[0], e.span[1])).toBe(e.text);
    }
  });
});

describe("PHI redaction — PRD §3.3 rule 2", () => {
  function buildPayload(result: Awaited<ReturnType<typeof analyze>>): string {
    // Exactly what would be POSTed to /api/events: a SentinelEvent.
    const event: SentinelEvent = SentinelEventSchema.parse({
      id: "evt_test",
      patient_ref: "pat_sarah_001",
      created_at: new Date().toISOString(),
      source: "voice_note",
      severity: "info",
      condition: "glp1_program",
      kind: "symptom_report",
      summary: result.summary,
      entities: result.entities,
      redaction: result.redaction,
    });
    return JSON.stringify({ ...event, redactedText: result.redactedText });
  }

  it("network payload contains NO PII strings from the fixture", async () => {
    for (const text of piiFixture.test_texts) {
      const payload = buildPayload(await analyze(text));
      for (const pii of piiFixture.pii) {
        expect(payload).not.toContain(pii);
      }
    }
  });

  it("payload for the mixed transcript + PII text is clean too", async () => {
    const mixed = `${piiFixture.test_texts[0]} — ${transcript}`;
    const payload = buildPayload(await analyze(mixed));
    for (const pii of piiFixture.pii) {
      expect(payload).not.toContain(pii);
    }
    expect(payload).toContain("queasy");
  });

  it("replaces PII with [REDACTED:TYPE] placeholders and reports the proof field", async () => {
    const result = await analyze(piiFixture.test_texts[0] ?? "");
    expect(result.redactedText).toMatch(/\[REDACTED:NAME\]/);
    expect(result.redactedText).toMatch(/\[REDACTED:PHONE\]/);
    expect(result.redaction.bytes_left_device).toBe(0);
    expect(result.redaction.pii_types_removed).toEqual(
      expect.arrayContaining(["NAME", "PHONE"]),
    );
  });

  it("strikes later standalone mentions of a name learned earlier in the session", async () => {
    await analyze("Hi it's Sarah Mitchell calling again");
    const second = await analyze("Sarah here, still feeling queasy");
    expect(second.redactedText).not.toContain("Sarah");
    expect(second.redactedText).toContain("[REDACTED:NAME]");
  });
});
