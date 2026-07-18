import { z } from "zod";

// §5.3 CardSpec (the generative UI contract — server → all surfaces)

export const CardBlockSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("trend"),
    title: z.string(),
    metric: z.string(),
    unit: z.string(),
    points: z.array(z.object({ t: z.string(), v: z.number() })),
    annotation: z.string().optional(),
    direction: z.enum(["up", "down", "flat"]),
  }),
  z.object({
    type: z.literal("action"),
    id: z.string(),
    label: z.string(),
    sublabel: z.string().optional(),
    style: z.enum(["primary", "quiet"]),
    mcp_tool: z.string().optional(),
    payload: z.record(z.unknown()).optional(),
  }),
  z.object({
    type: z.literal("guidance"),
    title: z.string(),
    body: z.string(),
    source: z.enum(["care_plan", "clinician", "sentinel"]),
  }),
  z.object({
    type: z.literal("checkin"),
    question: z.string(),
    options: z.array(z.string()),
    free_voice: z.boolean(),
  }),
  z.object({
    type: z.literal("status"),
    label: z.string(),
    state: z.enum(["pending", "approved", "arriving", "done"]),
    detail: z.string().optional(),
  }),
  z.object({
    type: z.literal("celebrate"),
    headline: z.string(),
    body: z.string(),
  }),
]);
export type CardBlock = z.infer<typeof CardBlockSchema>;

export const CardSpecSchema = z
  .object({
    card_id: z.string(),
    patient_ref: z.string(),
    generated_at: z.string(),
    mood: z.enum(["steady", "attention", "celebrate", "resolved"]), // drives §6 accent usage
    greeting: z.string(), // one sentence, warm, specific
    blocks: z.array(CardBlockSchema).max(5), // ordered; renderer is exhaustive
  })
  .superRefine((card, ctx) => {
    const primaries = card.blocks.filter(
      (b) => b.type === "action" && b.style === "primary"
    ).length;
    if (primaries > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "CardSpec may contain at most one primary action",
      });
    }
    if (card.mood === "attention") {
      const hasTrend = card.blocks.some((b) => b.type === "trend");
      const hasAction = card.blocks.some((b) => b.type === "action");
      if (!hasTrend || !hasAction) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "attention mood must include one trend and one action block",
        });
      }
    }
  });
export type CardSpec = z.infer<typeof CardSpecSchema>;
