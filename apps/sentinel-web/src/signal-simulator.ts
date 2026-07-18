// Workstream C1 — multi-signal simulator (PRD §4 Workstream C task 1).
//
// Replays fixtures/sarah-signals-9d.json (five aligned series) against a
// controllable sim clock. Emits typed SignalFrames on a subscribable stream that
// detectors consume. Raw readings never leave here except as detector output.

import {
  emptyWindow,
  type SignalDataset,
  type SignalFrame,
  type SignalReading,
  type SignalStream,
  type SignalSubscriber,
  type SignalWindow,
  type Subscription,
} from "./signals.js";

export type SpeedPreset = "1x" | "60x" | "instant";

export const SPEED_MULTIPLIER: Record<Exclude<SpeedPreset, "instant">, number> =
  {
    "1x": 1,
    "60x": 60,
  };

const DAY_MS = 24 * 60 * 60 * 1000;

// One flattened, time-sorted event on the master timeline.
interface TimelineItem {
  ms: number; // epoch ms of the reading
  reading: SignalReading;
}

export interface SimulatorStatus {
  playing: boolean;
  speed: SpeedPreset;
  now: string;
  simDay: number;
  progress: number;
  emittedCount: number;
  totalCount: number;
}

export type StatusSubscriber = (status: SimulatorStatus) => void;

export interface Simulator extends SignalStream {
  play(): void;
  pause(): void;
  toggle(): void;
  reset(): void;
  setSpeed(speed: SpeedPreset): void;
  jumpToDay(day: number): void;
  seekTo(iso: string): void;
  onStatus(fn: StatusSubscriber): Subscription;
  getStatus(): SimulatorStatus;
  destroy(): void;
}

function buildTimeline(data: SignalDataset): TimelineItem[] {
  const items: TimelineItem[] = [];
  const push = (r: SignalReading) =>
    items.push({ ms: Date.parse(r.t), reading: r });

  for (const reading of data.series.bp)
    push({ series: "bp", t: reading.t, reading });
  for (const reading of data.series.cgm)
    push({ series: "cgm", t: reading.t, reading });
  for (const reading of data.series.weight)
    push({ series: "weight", t: reading.t, reading });
  for (const reading of data.series.dose_log)
    push({ series: "dose_log", t: reading.t, reading });
  for (const reading of data.series.activity)
    push({ series: "activity", t: reading.t, reading });

  items.sort((a, b) => a.ms - b.ms);
  return items;
}

function pushIntoWindow(win: SignalWindow, r: SignalReading): void {
  switch (r.series) {
    case "bp":
      win.bp.push(r.reading);
      break;
    case "cgm":
      win.cgm.push(r.reading);
      break;
    case "weight":
      win.weight.push(r.reading);
      break;
    case "dose_log":
      win.dose_log.push(r.reading);
      break;
    case "activity":
      win.activity.push(r.reading);
      break;
  }
}

export interface SimulatorOptions {
  // Injected clock/scheduler so the engine is unit-testable without a browser.
  now?: () => number;
  schedule?: (fn: () => void) => number;
  cancel?: (handle: number) => void;
  initialSpeed?: SpeedPreset;
}

export function createSimulator(
  data: SignalDataset,
  opts: SimulatorOptions = {},
): Simulator {
  const timeline = buildTimeline(data);
  const startMs = Date.parse(data.start);
  const endMs =
    timeline.length > 0 ? timeline[timeline.length - 1]!.ms : startMs;
  const totalCount = timeline.length;

  const now = opts.now ?? (() => performance.now());
  const schedule =
    opts.schedule ??
    ((fn) =>
      requestAnimationFrame(fn) as unknown as number);
  const cancel =
    opts.cancel ?? ((h) => cancelAnimationFrame(h as unknown as number));

  const frameSubs = new Set<SignalSubscriber>();
  const statusSubs = new Set<StatusSubscriber>();

  let window: SignalWindow = emptyWindow();
  let cursor = 0; // index of next unemitted timeline item
  let simClockMs = startMs; // current sim time
  let speed: SpeedPreset = opts.initialSpeed ?? "60x";
  let playing = false;
  let rafHandle: number | null = null;
  let lastWall = 0;

  function simDayOf(ms: number): number {
    return Math.min(data.days, Math.floor((ms - startMs) / DAY_MS) + 1);
  }

  function progressOf(ms: number): number {
    if (endMs <= startMs) return 1;
    return Math.max(0, Math.min(1, (ms - startMs) / (endMs - startMs)));
  }

  function status(): SimulatorStatus {
    return {
      playing,
      speed,
      now: new Date(simClockMs).toISOString(),
      simDay: simDayOf(simClockMs),
      progress: progressOf(simClockMs),
      emittedCount: cursor,
      totalCount,
    };
  }

  function emitStatus(): void {
    const s = status();
    for (const fn of statusSubs) fn(s);
  }

  // Advance the cursor to include every reading at or before `targetMs`,
  // then emit ONE frame with everything newly crossed.
  function advanceTo(targetMs: number): void {
    simClockMs = Math.max(simClockMs, Math.min(targetMs, endMs));
    const emitted: SignalReading[] = [];
    while (cursor < timeline.length && timeline[cursor]!.ms <= simClockMs) {
      const item = timeline[cursor]!;
      pushIntoWindow(window, item.reading);
      emitted.push(item.reading);
      cursor++;
    }
    if (emitted.length > 0) {
      const frame: SignalFrame = {
        now: new Date(simClockMs).toISOString(),
        simDay: simDayOf(simClockMs),
        progress: progressOf(simClockMs),
        emitted,
        // shallow snapshot so subscribers can't mutate our internal window
        window: {
          bp: window.bp.slice(),
          cgm: window.cgm.slice(),
          weight: window.weight.slice(),
          dose_log: window.dose_log.slice(),
          activity: window.activity.slice(),
        },
      };
      for (const fn of frameSubs) fn(frame);
    }
    emitStatus();
  }

  function tick(): void {
    if (!playing) return;
    const wall = now();
    const dtWall = wall - lastWall;
    lastWall = wall;
    const mult = speed === "instant" ? Infinity : SPEED_MULTIPLIER[speed];
    const nextSim =
      mult === Infinity ? endMs : simClockMs + dtWall * mult;
    advanceTo(nextSim);
    if (cursor >= timeline.length) {
      playing = false;
      rafHandle = null;
      emitStatus();
      return;
    }
    rafHandle = schedule(tick);
  }

  function play(): void {
    if (playing || cursor >= timeline.length) return;
    playing = true;
    lastWall = now();
    if (speed === "instant") {
      advanceTo(endMs);
      playing = false;
      emitStatus();
      return;
    }
    rafHandle = schedule(tick);
    emitStatus();
  }

  function pause(): void {
    if (!playing) return;
    playing = false;
    if (rafHandle !== null) {
      cancel(rafHandle);
      rafHandle = null;
    }
    emitStatus();
  }

  function toggle(): void {
    if (playing) pause();
    else play();
  }

  function reset(): void {
    pause();
    window = emptyWindow();
    cursor = 0;
    simClockMs = startMs;
    emitStatus();
  }

  function setSpeed(next: SpeedPreset): void {
    speed = next;
    if (next === "instant" && playing) {
      advanceTo(endMs);
      pause();
      return;
    }
    lastWall = now();
    emitStatus();
  }

  // Emit everything up to the END of the requested day (1-based).
  function jumpToDay(day: number): void {
    pause();
    const clamped = Math.max(1, Math.min(data.days, day));
    const targetMs = startMs + clamped * DAY_MS - 1;
    if (targetMs < simClockMs) {
      // rewinding: rebuild the window from scratch
      window = emptyWindow();
      cursor = 0;
      simClockMs = startMs;
    }
    advanceTo(targetMs);
  }

  function seekTo(iso: string): void {
    pause();
    const targetMs = Date.parse(iso);
    if (targetMs < simClockMs) {
      window = emptyWindow();
      cursor = 0;
      simClockMs = startMs;
    }
    advanceTo(targetMs);
  }

  return {
    subscribe(fn: SignalSubscriber): Subscription {
      frameSubs.add(fn);
      return {
        unsubscribe() {
          frameSubs.delete(fn);
        },
      };
    },
    onStatus(fn: StatusSubscriber): Subscription {
      statusSubs.add(fn);
      fn(status());
      return {
        unsubscribe() {
          statusSubs.delete(fn);
        },
      };
    },
    getStatus: status,
    play,
    pause,
    toggle,
    reset,
    setSpeed,
    jumpToDay,
    seekTo,
    destroy() {
      pause();
      frameSubs.clear();
      statusSubs.clear();
    },
  };
}
