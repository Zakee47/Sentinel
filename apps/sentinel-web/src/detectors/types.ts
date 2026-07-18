// Detector input contracts (Workstream C2, PRD §4 / §5.1).
//
// Detectors are PURE functions of the form (signalWindow, options) => SentinelEvent[].
// The raw signal shapes below mirror `fixtures/sarah-signals-9d.json` exactly so the
// signal-simulator session can feed slices of the live in-browser series straight in.
// Nothing here touches the DOM, the network, or the simulator — that integration is
// owned by another workstream.

import type { Entity } from "@sentinel/shared-types";

/** One blood-pressure reading (twice daily in the fixture). */
export interface BpReading {
  t: string; // ISO8601
  context: "morning" | "evening" | (string & {});
  systolic: number;
  diastolic: number;
  heart_rate?: number;
}

/** One CGM sample (5-minute cadence in the fixture). */
export interface CgmSample {
  t: string; // ISO8601
  v: number; // mmol/L
}

/** One smart-scale weight entry (daily until logging stops — the gap is the signal). */
export interface WeightEntry {
  t: string; // ISO8601
  v: number; // kg
}

/** One medication dose-confirmation log entry. */
export interface DoseLogEntry {
  t: string; // ISO8601 — the scheduled dose time
  medication: string;
  dose: string;
  confirmed: boolean;
  note?: string;
}

/** One daily step count. */
export interface ActivityEntry {
  t: string; // ISO8601
  steps: number;
}

/**
 * A NER entity carrying the time it was observed (e.g. the voice-note timestamp).
 * Extends the shared `Entity` so it drops cleanly into `SentinelEvent.entities`;
 * `observed_at` is detector-local provenance used for time correlation only.
 */
export interface TimedEntity extends Entity {
  observed_at?: string; // ISO8601
}

/**
 * A window of aligned patient signals. Every field is optional so a detector can be
 * driven with only the series it needs, and so callers can pass whatever slice the
 * simulator currently holds in memory.
 */
export interface SignalWindow {
  bp?: BpReading[];
  cgm?: CgmSample[];
  weight?: WeightEntry[];
  dose_log?: DoseLogEntry[];
  activity?: ActivityEntry[];
  /** SYMPTOM/DRUG/etc. entities from the on-device voice pipeline (already redacted). */
  entities?: TimedEntity[];
}

/** Deterministic id minting — inject in tests for stable, referenceable event ids. */
export type IdFactory = (kind: import("@sentinel/shared-types").SentinelEvent["kind"]) => string;

/** Context shared by every detector. */
export interface DetectorContext {
  /** Evaluation "now" (ISO8601). Defaults to the latest timestamp in the window. */
  now?: string;
  /** Opaque patient token. Defaults to "pat_sarah_001". */
  patient_ref?: string;
  /** Analysis window in hours. Defaults per-detector (72). */
  window_hours?: number;
  /**
   * PII categories the upstream pipeline stripped before these signals reached the
   * detector. Copied verbatim into `redaction.pii_types_removed`. Defaults to [].
   */
  pii_types_removed?: string[];
  /** Deterministic id factory (tests). Defaults to an internal counter. */
  nextId?: IdFactory;
}
