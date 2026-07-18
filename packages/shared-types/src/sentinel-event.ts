import { z } from "zod";

// §5.1 SentinelEvent (device → cloud)

export const EntitySchema = z.object({
  text: z.string(),
  label: z.enum(["DISEASE", "DRUG", "SYMPTOM", "ANATOMY", "MEASUREMENT"]),
  score: z.number().min(0).max(1),
  span: z.tuple([z.number(), z.number()]),
});
export type Entity = z.infer<typeof EntitySchema>;

export const SentinelEventSchema = z.object({
  id: z.string(), // evt_ulid
  patient_ref: z.string(), // opaque token, e.g. "pat_sarah_001"
  created_at: z.string(), // ISO8601
  source: z.enum([
    "bp_detector",
    "glucose_detector",
    "disengagement_detector",
    "voice_note",
    "manual_checkin",
  ]),
  severity: z.enum(["info", "attention", "urgent"]), // urgent never auto-messages; flags queue
  condition: z.enum(["hypertension", "t2d", "glp1_program"]), // which demo act this belongs to
  kind: z.enum([
    "bp_pattern",
    "glucose_pattern",
    "disengagement_pattern",
    "side_effect",
    "symptom_report",
    "adherence_gap",
    "measurement",
  ]),
  summary: z.string().max(280), // de-identified, human-readable
  entities: z.array(EntitySchema), // from OpenMed NER
  correlated_event_ids: z.array(z.string()).optional(), // e.g. bp_pattern <-> headache symptom
  metrics: z
    .object({
      fasting_glucose_mmol: z.array(z.number()).optional(),
      time_in_range_pct: z.number().optional(),
      bp_mornings: z
        .array(z.object({ systolic: z.number(), diastolic: z.number() }))
        .optional(), // last N morning readings
      weight_kg_delta_program: z.number().optional(), // e.g. -4.2
      days_since_last_log: z.number().optional(),
      dose_confirmed: z.boolean().optional(),
      trend: z.enum(["rising", "stable", "falling"]),
      window_hours: z.number(),
    })
    .optional(), // aggregates ONLY — never raw series
  redaction: z.object({
    pii_types_removed: z.array(z.string()),
    bytes_left_device: z.literal(0),
  }), // the proof field
});
export type SentinelEvent = z.infer<typeof SentinelEventSchema>;
