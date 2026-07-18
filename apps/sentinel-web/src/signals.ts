// Workstream C1 — the on-device signal contract (PRD §4 Workstream C, §5.1).
//
// This module is the black-box boundary between the multi-signal simulator
// (src/signal-simulator.ts, this session) and the three detectors
// (src/detectors/**, a parallel session). It defines:
//   1. The raw reading shapes for the five aligned series (fixture: sarah-signals-9d.json).
//   2. A subscribable SignalFrame stream the simulator emits.
//   3. The Detector interface: a PURE function, readings-window in → SentinelEvent[] out.
//
// Raw series live ONLY in browser memory (PRD §3.3 rule 1); only the SentinelEvents
// a detector produces ever leave the device, and only when the network is enabled.

import type { SentinelEvent } from "@sentinel/shared-types";

// ── Raw readings (mirror fixtures/sarah-signals-9d.json series) ──────────────

export type SeriesKind = "bp" | "cgm" | "weight" | "dose_log" | "activity";

export interface BpReading {
  t: string; // ISO8601
  context: "morning" | "evening";
  systolic: number;
  diastolic: number;
  heart_rate: number;
}

export interface CgmReading {
  t: string;
  v: number; // mmol/L
}

export interface WeightReading {
  t: string;
  v: number; // kg
}

export interface DoseLogEntry {
  t: string;
  medication: string;
  dose: string;
  confirmed: boolean;
  note?: string;
}

export interface ActivityReading {
  t: string;
  steps: number;
}

// The full fixture shape.
export interface SignalDataset {
  patient_ref: string;
  start: string;
  days: number;
  description?: string;
  series: {
    bp: BpReading[];
    cgm: CgmReading[];
    weight: WeightReading[];
    dose_log: DoseLogEntry[];
    activity: ActivityReading[];
  };
}

// ── The window a detector consumes (all readings emitted up to `now`) ────────

export interface SignalWindow {
  bp: BpReading[];
  cgm: CgmReading[];
  weight: WeightReading[];
  dose_log: DoseLogEntry[];
  activity: ActivityReading[];
}

export function emptyWindow(): SignalWindow {
  return { bp: [], cgm: [], weight: [], dose_log: [], activity: [] };
}

// A single reading tagged with its series — what the stream emits per tick.
export type SignalReading =
  | { series: "bp"; t: string; reading: BpReading }
  | { series: "cgm"; t: string; reading: CgmReading }
  | { series: "weight"; t: string; reading: WeightReading }
  | { series: "dose_log"; t: string; reading: DoseLogEntry }
  | { series: "activity"; t: string; reading: ActivityReading };

// ── The subscribable stream ──────────────────────────────────────────────────

// Emitted on every simulator tick. `emitted` are the readings that just crossed
// the sim clock; `window` is the cumulative window detectors run against.
export interface SignalFrame {
  now: string; // current sim clock (ISO8601)
  simDay: number; // 1..N, day index within the replay
  progress: number; // 0..1 through the whole trace
  emitted: SignalReading[];
  window: SignalWindow;
}

export type SignalSubscriber = (frame: SignalFrame) => void;

export interface Subscription {
  unsubscribe(): void;
}

export interface SignalStream {
  subscribe(fn: SignalSubscriber): Subscription;
}

// ── The detector contract (implemented in src/detectors/** by a parallel session) ──

export interface DetectorContext {
  patient_ref: string;
  now: string; // sim clock, so detectors emit deterministic created_at
}

// A detector is PURE: same window + context → same events. It must produce
// schema-valid SentinelEvents (packages/shared-types §5.1) with STABLE ids so
// repeated evaluation of a growing window does not spam duplicates — the surface
// dedupes by `id`.
export type Detector = (
  window: SignalWindow,
  ctx: DetectorContext,
) => SentinelEvent[];

// The shape src/detectors/index.ts is expected to export.
export interface DetectorModule {
  detectors: Detector[];
}

// No-op placeholder used until real detectors merge / if the module is absent.
export const noopDetector: Detector = () => [];
