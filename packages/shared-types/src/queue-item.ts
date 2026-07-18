import { z } from "zod";
import { SentinelEventSchema } from "./sentinel-event.js";
import { ChartSchema } from "./mcp-tools.js";

// §5.4 QueueItem (server ↔ clinician UI)

export const QueueItemSchema = z.object({
  id: z.string(),
  created_at: z.string(),
  patient_ref: z.string(),
  patient_display: z.string(), // re-identified here only
  origin: z.enum(["mcp_tool", "sentinel_event", "whatsapp"]),
  request: z.object({ tool: z.string(), input: z.record(z.unknown()) }),
  evidence: z.object({
    events: z.array(SentinelEventSchema),
    charts: z.array(ChartSchema),
  }),
  // composite items allowed: ONE queue item may bundle titration-hold + kit order + BP focus
  draft_summary: z.string(), // what the agent proposes, 2–3 sentences
  status: z.enum(["pending", "approved", "adjusted", "declined"]),
  clinician_note: z.string().optional(),
  resolved_at: z.string().optional(),
});
export type QueueItem = z.infer<typeof QueueItemSchema>;
