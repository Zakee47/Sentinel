// Shared, side-effect-free helpers for the detectors.

import type { Entity, SentinelEvent } from "@sentinel/shared-types";
import type { DetectorContext, IdFactory, TimedEntity } from "./types.js";

export const DEFAULT_PATIENT_REF = "pat_sarah_001";
export const MAX_SUMMARY_LEN = 280;

/** Epoch millis for an ISO timestamp. */
export function ms(t: string): number {
  return Date.parse(t);
}

/** Signed hours from `b` to `a` (a - b). */
export function hoursBetween(a: string, b: string): number {
  return (ms(a) - ms(b)) / 3_600_000;
}

/** Local calendar-day key (UTC) for grouping, e.g. "2026-07-17". */
export function dayKey(t: string): string {
  return new Date(ms(t)).toISOString().slice(0, 10);
}

/** UTC hour of a timestamp. */
export function hourOf(t: string): number {
  return new Date(ms(t)).getUTCHours();
}

export function mean(xs: readonly number[]): number {
  if (xs.length === 0) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

export function round(n: number, dp = 1): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

/** Guarantees the de-identified summary honours the §5.1 280-char cap. */
export function clampSummary(s: string): string {
  return s.length <= MAX_SUMMARY_LEN ? s : `${s.slice(0, MAX_SUMMARY_LEN - 1).trimEnd()}…`;
}

/** The §5.1 proof field. `bytes_left_device` is always the literal 0. */
export function makeRedaction(piiTypesRemoved: readonly string[] = []): SentinelEvent["redaction"] {
  return { pii_types_removed: [...piiTypesRemoved], bytes_left_device: 0 };
}

/** Strip detector-local provenance so the entity matches the shared `Entity` shape. */
export function toEntity(e: TimedEntity | Entity): Entity {
  return { text: e.text, label: e.label, score: e.score, span: e.span };
}

/** A deterministic, monotonic id factory (stable within a single run). */
export function createIdFactory(): IdFactory {
  let seq = 0;
  return (kind) => `evt_${kind}_${(seq++).toString(36).padStart(4, "0")}`;
}

/**
 * Resolve the evaluation instant. Prefer an explicit `now`, otherwise fall back to the
 * latest timestamp seen across the provided series, otherwise the wall clock.
 */
export function resolveNow(explicit: string | undefined, timestamps: readonly string[]): string {
  if (explicit) return explicit;
  let latest = Number.NEGATIVE_INFINITY;
  for (const t of timestamps) {
    const v = ms(t);
    if (Number.isFinite(v) && v > latest) latest = v;
  }
  return Number.isFinite(latest) ? new Date(latest).toISOString() : new Date().toISOString();
}

/** Common fields resolved from a `DetectorContext`. */
export interface ResolvedContext {
  now: string;
  patient_ref: string;
  pii_types_removed: string[];
  nextId: IdFactory;
}

export function resolveContext(
  ctx: DetectorContext | undefined,
  timestamps: readonly string[]
): ResolvedContext {
  return {
    now: resolveNow(ctx?.now, timestamps),
    patient_ref: ctx?.patient_ref ?? DEFAULT_PATIENT_REF,
    pii_types_removed: ctx?.pii_types_removed ?? [],
    nextId: ctx?.nextId ?? createIdFactory(),
  };
}
