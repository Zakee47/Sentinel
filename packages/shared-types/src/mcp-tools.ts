import { z } from "zod";
import { SentinelEventSchema } from "./sentinel-event.js";

// §5.2 MCP tool input/output schemas (Skybridge tool definitions; all reads fixture/Medplum-backed)

// 1. get_care_plan — READ
export const GetCarePlanInputSchema = z.object({ patient_ref: z.string() });
export type GetCarePlanInput = z.infer<typeof GetCarePlanInputSchema>;

export const GetCarePlanOutputSchema = z.object({
  program: z.literal("glp1_weight"),
  week: z.number(),
  conditions: z.array(z.enum(["obesity", "t2d", "hypertension"])), // Sarah: all three
  medications: z.array(
    z.object({
      name: z.string(),
      dose: z.string(),
      schedule: z.string(),
      for: z.string(),
    })
  ),
  goals: z.array(z.string()),
  adherence_pct: z.number(),
  care_team: z.array(z.object({ name: z.string(), role: z.string() })),
});
export type GetCarePlanOutput = z.infer<typeof GetCarePlanOutputSchema>;

// 2. interpret_biomarkers — READ + reasoning (cross-condition — the Act 3 star)
export const InterpretBiomarkersInputSchema = z.object({
  patient_ref: z.string(),
  window_hours: z.number().optional(), // default 72
  focus: z.enum(["glucose", "bp", "weight", "all"]).optional(), // default "all"
});
export type InterpretBiomarkersInput = z.infer<typeof InterpretBiomarkersInputSchema>;

export const ChartSchema = z.object({
  metric: z.enum(["glucose_mmol", "bp_systolic", "weight_kg"]),
  points: z.array(z.object({ t: z.string(), v: z.number() })),
});
export type Chart = z.infer<typeof ChartSchema>;

export const InterpretBiomarkersOutputSchema = z.object({
  headline: z.string(), // plain-language, B1 reading level
  detail: z.string(), // MUST connect conditions when relevant
  flags: z.array(SentinelEventSchema.shape.kind),
  charts: z.array(ChartSchema), // downsampled for EvidenceChart
  confidence: z.enum(["clear", "suggestive", "insufficient_data"]),
});
export type InterpretBiomarkersOutput = z.infer<typeof InterpretBiomarkersOutputSchema>;

// 3. order_test_kit — ACTION (gated)
export const OrderTestKitInputSchema = z.object({
  patient_ref: z.string(),
  kit_type: z.enum(["hba1c", "lipid", "metabolic_panel", "bp_monitoring_7d"]),
  reason: z.string(),
});
export type OrderTestKitInput = z.infer<typeof OrderTestKitInputSchema>;

export const OrderTestKitOutputSchema = z.object({
  request_id: z.string(),
  status: z.literal("pending_clinician_review"),
  eta_if_approved: z.string(),
});
export type OrderTestKitOutput = z.infer<typeof OrderTestKitOutputSchema>;

// 4. request_titration — ACTION (gated)
export const RequestTitrationInputSchema = z.object({
  patient_ref: z.string(),
  direction: z.enum(["hold", "decrease", "increase"]),
  rationale: z.string(),
  evidence_event_ids: z.array(z.string()),
});
export type RequestTitrationInput = z.infer<typeof RequestTitrationInputSchema>;

export const RequestTitrationOutputSchema = z.object({
  request_id: z.string(),
  status: z.literal("pending_clinician_review"),
  current_dose: z.string(),
  proposed: z.string(),
});
export type RequestTitrationOutput = z.infer<typeof RequestTitrationOutputSchema>;

// 5. escalate_to_clinician — ACTION (gated, always allowed)
export const EscalateToClinicianInputSchema = z.object({
  patient_ref: z.string(),
  message: z.string(),
  attach_events: z.array(z.string()),
  urgency: z.enum(["routine", "soon", "urgent"]),
});
export type EscalateToClinicianInput = z.infer<typeof EscalateToClinicianInputSchema>;

export const EscalateToClinicianOutputSchema = z.object({
  request_id: z.string(),
  status: z.literal("queued"),
  expected_response: z.enum(["within 24h", "within 4h"]),
});
export type EscalateToClinicianOutput = z.infer<typeof EscalateToClinicianOutputSchema>;

// Every ACTION tool: (a) appends to audit log, (b) creates a QueueItem, (c) NEVER returns success/executed.
