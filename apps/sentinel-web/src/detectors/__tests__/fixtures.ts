// Test helpers: load the shared 9-day signal fixture and shape it into a SignalWindow.
// Loaded via fs (not a JSON import) to keep tsc from inflating a ~200KB literal type.

import { readFileSync } from "node:fs";
import type {
  ActivityEntry,
  BpReading,
  CgmSample,
  DoseLogEntry,
  SignalWindow,
  WeightEntry,
} from "../types.js";

interface SignalsFixture {
  patient_ref: string;
  start: string;
  days: number;
  series: {
    bp: BpReading[];
    cgm: CgmSample[];
    weight: WeightEntry[];
    dose_log: DoseLogEntry[];
    activity: ActivityEntry[];
  };
}

const raw = readFileSync(
  new URL("../../../../../fixtures/sarah-signals-9d.json", import.meta.url),
  "utf8"
);

export const signals = JSON.parse(raw) as SignalsFixture;

/** The full 9-day window (all five aligned series). */
export const fullWindow: SignalWindow = {
  bp: signals.series.bp,
  cgm: signals.series.cgm,
  weight: signals.series.weight,
  dose_log: signals.series.dose_log,
  activity: signals.series.activity,
};

/** "Jump to day 9" evaluation instant used across the day-9 firing tests. */
export const DAY9_NOW = "2026-07-17T09:00:00.000Z";

/**
 * A deliberately quiet window: flat, in-range signals with fresh logging and confirmed
 * doses. No detector should fire on this.
 */
export function quietWindow(): SignalWindow {
  const days = ["2026-07-13", "2026-07-14", "2026-07-15", "2026-07-16", "2026-07-17"];
  return {
    bp: days.flatMap((d) => [
      { t: `${d}T07:30:00.000Z`, context: "morning", systolic: 122, diastolic: 78, heart_rate: 66 },
      { t: `${d}T20:00:00.000Z`, context: "evening", systolic: 120, diastolic: 76, heart_rate: 68 },
    ]),
    cgm: days.flatMap((d) =>
      [0, 3, 6, 8, 12, 18].map((h) => ({
        t: `${d}T${String(h).padStart(2, "0")}:00:00.000Z`,
        v: 5.6 + (h === 8 ? 0.6 : 0), // small, flat pre-breakfast bump every day
      }))
    ),
    weight: days.map((d, i) => ({ t: `${d}T07:45:00.000Z`, v: 90 - i * 0.1 })),
    dose_log: [
      { t: "2026-07-15T18:00:00.000Z", medication: "tirzepatide", dose: "5mg", confirmed: true },
    ],
    activity: days.map((d) => ({ t: `${d}T23:59:00.000Z`, steps: 7800 })),
  };
}
