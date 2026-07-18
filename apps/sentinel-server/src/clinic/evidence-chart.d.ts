import type { QueueItem } from "@sentinel/shared-types";

export type Evidence = QueueItem["evidence"];

export function timeDomain(
  charts: Evidence["charts"],
  events: Evidence["events"]
): [number, number];
export function xScale(
  t: string,
  domain: [number, number],
  x0: number,
  width: number
): number;
export function yScale(
  v: number,
  vmin: number,
  vmax: number,
  yTop: number,
  height: number
): number;
export function valueRange(
  points: { t: string; v: number }[],
  pad?: number
): [number, number];
export function renderEvidenceChart(
  evidence: Evidence,
  opts?: { width?: number; laneHeight?: number }
): string;
