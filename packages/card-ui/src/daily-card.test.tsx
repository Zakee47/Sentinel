import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CardSpecSchema, type CardBlock } from "@sentinel/shared-types";
import { DailyCard, renderBlock } from "./index";
import steady from "../../../fixtures/cards/steady.json";
import attention from "../../../fixtures/cards/attention.json";
import attentionInClaude from "../../../fixtures/cards/attention-in-claude.json";
import resolved from "../../../fixtures/cards/resolved.json";

const fixtures = { steady, attention, attentionInClaude, resolved };

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");

describe("DailyCard", () => {
  for (const [name, raw] of Object.entries(fixtures)) {
    it(`renders the ${name} fixture`, () => {
      const spec = CardSpecSchema.parse(raw);
      const html = renderToStaticMarkup(<DailyCard spec={spec} />);
      expect(html).toContain("em-card");
      expect(html).toContain(esc(spec.greeting));
      expect(html).toContain(`data-mood="${spec.mood}"`);
      for (const block of spec.blocks) {
        if (block.type === "action") expect(html).toContain(esc(block.label));
        if (block.type === "guidance") expect(html).toContain(esc(block.title));
        if (block.type === "checkin") expect(html).toContain(esc(block.question));
        if (block.type === "status") expect(html).toContain(esc(block.label));
        if (block.type === "celebrate") expect(html).toContain(esc(block.headline));
        if (block.type === "trend") expect(html).toContain(esc(block.title));
      }
    });
  }

  it("renders at most one primary action per fixture", () => {
    for (const raw of Object.values(fixtures)) {
      const spec = CardSpecSchema.parse(raw);
      const html = renderToStaticMarkup(<DailyCard spec={spec} />);
      const primaries = html.match(/em-action--primary/g) ?? [];
      expect(primaries.length).toBeLessThanOrEqual(1);
    }
  });

  it("uses annotation as the trend chart aria-label", () => {
    const spec = CardSpecSchema.parse(attention);
    const html = renderToStaticMarkup(<DailyCard spec={spec} />);
    const trend = spec.blocks.find((b) => b.type === "trend");
    expect(trend?.type).toBe("trend");
    if (trend?.type === "trend" && trend.annotation) {
      expect(html).toContain(esc(trend.annotation));
    }
  });

  it("never emits hardcoded hex colors", () => {
    for (const raw of Object.values(fixtures)) {
      const spec = CardSpecSchema.parse(raw);
      const html = renderToStaticMarkup(<DailyCard spec={spec} />);
      expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });
});

describe("renderBlock registry", () => {
  const blocks: CardBlock[] = [
    {
      type: "trend",
      title: "Weight",
      metric: "weight_kg",
      unit: "kg",
      points: [
        { t: "2026-07-01", v: 94 },
        { t: "2026-07-08", v: 93 },
      ],
      direction: "down",
    },
    { type: "action", id: "a1", label: "Do it", style: "primary" },
    { type: "action", id: "a2", label: "Maybe later", style: "quiet" },
    { type: "guidance", title: "Tip", body: "Rest.", source: "clinician" },
    { type: "checkin", question: "How?", options: ["OK"], free_voice: true },
    { type: "status", label: "Kit", state: "arriving", detail: "Tuesday" },
    { type: "celebrate", headline: "Well done", body: "Five weeks in." },
  ];

  it("covers every CardBlock type", () => {
    for (const block of blocks) {
      const html = renderToStaticMarkup(renderBlock(block, "k"));
      expect(html.length).toBeGreaterThan(0);
    }
  });

  it("throws on an unknown block type", () => {
    expect(() =>
      renderBlock({ type: "nope" } as unknown as CardBlock, "k")
    ).toThrow(/Unknown CardBlock type/);
  });
});
