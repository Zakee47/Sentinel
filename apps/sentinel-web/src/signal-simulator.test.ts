import { describe, it, expect } from "vitest";
import { createSimulator, type SimulatorOptions } from "./signal-simulator.js";
import type { SignalDataset, SignalFrame } from "./signals.js";

const dataset: SignalDataset = {
  patient_ref: "pat_test_001",
  start: "2026-07-09T00:00:00.000Z",
  days: 3,
  series: {
    bp: [
      { t: "2026-07-09T07:30:00.000Z", context: "morning", systolic: 138, diastolic: 87, heart_rate: 69 },
      { t: "2026-07-10T07:30:00.000Z", context: "morning", systolic: 140, diastolic: 88, heart_rate: 70 },
      { t: "2026-07-11T07:30:00.000Z", context: "morning", systolic: 151, diastolic: 96, heart_rate: 72 },
    ],
    cgm: [
      { t: "2026-07-09T00:00:00.000Z", v: 6.2 },
      { t: "2026-07-10T00:00:00.000Z", v: 6.4 },
      { t: "2026-07-11T00:00:00.000Z", v: 7.1 },
    ],
    weight: [{ t: "2026-07-09T07:45:00.000Z", v: 92.4 }],
    dose_log: [
      { t: "2026-07-08T18:00:00.000Z", medication: "tirzepatide", dose: "5mg", confirmed: true },
    ],
    activity: [
      { t: "2026-07-09T23:59:00.000Z", steps: 7000 },
      { t: "2026-07-10T23:59:00.000Z", steps: 6800 },
      { t: "2026-07-11T23:59:00.000Z", steps: 4200 },
    ],
  },
};

// Deterministic manual clock/scheduler.
function manualOpts(): SimulatorOptions & { advance: (ms: number) => void; flush: () => void } {
  let clock = 0;
  const queue: (() => void)[] = [];
  return {
    now: () => clock,
    schedule: (fn) => {
      queue.push(fn);
      return queue.length;
    },
    cancel: () => {},
    advance: (ms) => {
      clock += ms;
    },
    flush: () => {
      const jobs = queue.splice(0, queue.length);
      for (const j of jobs) j();
    },
    initialSpeed: "60x",
  };
}

describe("signal simulator", () => {
  it("emits nothing before playing and reports totals", () => {
    const sim = createSimulator(dataset, manualOpts());
    const s = sim.getStatus();
    expect(s.emittedCount).toBe(0);
    expect(s.totalCount).toBe(11);
    expect(s.playing).toBe(false);
  });

  it("instant speed replays the whole trace in one frame", () => {
    const frames: SignalFrame[] = [];
    const sim = createSimulator(dataset, manualOpts());
    sim.subscribe((f) => frames.push(f));
    sim.setSpeed("instant");
    sim.play();
    expect(frames.length).toBe(1);
    const w = frames[0]!.window;
    expect(w.bp).toHaveLength(3);
    expect(w.cgm).toHaveLength(3);
    expect(w.activity).toHaveLength(3);
    expect(sim.getStatus().emittedCount).toBe(11);
    expect(sim.getStatus().progress).toBe(1);
  });

  it("jump to day emits every reading up to end of that day", () => {
    const frames: SignalFrame[] = [];
    const sim = createSimulator(dataset, manualOpts());
    sim.subscribe((f) => frames.push(f));
    sim.jumpToDay(1);
    const w1 = frames[frames.length - 1]!.window;
    // day 1 morning bp + day-1 cgm + weight + activity
    expect(w1.bp).toHaveLength(1);
    expect(w1.bp[0]!.systolic).toBe(138);
    sim.jumpToDay(3);
    const w3 = frames[frames.length - 1]!.window;
    expect(w3.bp).toHaveLength(3);
    expect(w3.activity).toHaveLength(3);
  });

  it("advances incrementally under a manual clock at 60x", () => {
    const frames: SignalFrame[] = [];
    const opts = manualOpts();
    const sim = createSimulator(dataset, opts);
    sim.subscribe((f) => frames.push(f));
    sim.play();
    // 60x: advancing 1 real hour = 60 sim hours = 2.5 sim days
    opts.advance(60 * 60 * 1000);
    opts.flush();
    expect(sim.getStatus().emittedCount).toBeGreaterThan(0);
    expect(sim.getStatus().simDay).toBeGreaterThanOrEqual(2);
  });

  it("reset clears the window and cursor", () => {
    const sim = createSimulator(dataset, manualOpts());
    sim.setSpeed("instant");
    sim.play();
    expect(sim.getStatus().emittedCount).toBe(11);
    sim.reset();
    expect(sim.getStatus().emittedCount).toBe(0);
    expect(sim.getStatus().simDay).toBe(1);
  });

  it("subscribers can unsubscribe", () => {
    const frames: SignalFrame[] = [];
    const sim = createSimulator(dataset, manualOpts());
    const sub = sim.subscribe((f) => frames.push(f));
    sub.unsubscribe();
    sim.setSpeed("instant");
    sim.play();
    expect(frames).toHaveLength(0);
  });
});
