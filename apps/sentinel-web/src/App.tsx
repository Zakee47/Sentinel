// Workstream C1 — patient device surface shell (PRD §4 Workstream C, §6.3/§6.4).
//
// Owns: the five live signal tiles, the SentinelEvent log, the simulator
// controls, the "quiet pulse" privacy pill and the airplane-mode toggle. Wires
// the simulator stream into the detectors (real ones as a black box, placeholder
// until they merge) and POSTs only de-identified SentinelEvents when the network
// is enabled. Keeps a mount point for the on-device pipeline panel.

import { useEffect, useMemo, useRef, useState } from "react";
import type { SentinelEvent } from "@sentinel/shared-types";
import "./app.css";

import signalsJson from "../../../fixtures/sarah-signals-9d.json";
import type { SignalDataset, SignalWindow, Detector } from "./signals.js";
import { emptyWindow } from "./signals.js";
import {
  createSimulator,
  type SimulatorStatus,
  type SpeedPreset,
} from "./signal-simulator.js";
import { placeholderDetectors } from "./placeholder-detectors.js";
import { loadDetectors } from "./detectors-loader.js";
import {
  installFetchGuard,
  isNetworkEnabled,
  setNetworkEnabled,
} from "./airplane.js";

import { PrivacyPill, type PillShared } from "./ui/PrivacyPill.js";
import { AirplaneToggle } from "./ui/AirplaneToggle.js";
import { SimulatorControls } from "./ui/SimulatorControls.js";
import { SignalTiles } from "./ui/SignalTiles.js";
import { EventLog, type LoggedEvent } from "./ui/EventLog.js";
import { PipelinePanelMount } from "./ui/PipelinePanelMount.js";

const dataset = signalsJson as unknown as SignalDataset;

installFetchGuard();

async function postEvent(event: SentinelEvent): Promise<void> {
  try {
    await fetch("/api/events", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(event),
    });
  } catch {
    // Airplane mode or server down — the event is already in the local log.
  }
}

export function App() {
  const simulator = useMemo(() => createSimulator(dataset), []);

  const [status, setStatus] = useState<SimulatorStatus>(() =>
    simulator.getStatus(),
  );
  const [win, setWin] = useState<SignalWindow>(() => emptyWindow());
  const [events, setEvents] = useState<LoggedEvent[]>([]);
  const [airplane, setAirplane] = useState(true); // start offline (network silent)
  const [shared, setShared] = useState<PillShared | null>(null);
  const [processing, setProcessing] = useState(false);
  const [detectorSource, setDetectorSource] = useState<"real" | "placeholder">(
    "placeholder",
  );

  const detectorsRef = useRef<Detector[]>(placeholderDetectors);
  const seenRef = useRef<Set<string>>(new Set());
  const sharedTimer = useRef<number | null>(null);
  const procTimer = useRef<number | null>(null);

  // Load the real detectors (black box) if present; keep placeholders otherwise.
  useEffect(() => {
    let alive = true;
    void loadDetectors().then((r) => {
      if (!alive) return;
      detectorsRef.current = r.detectors;
      setDetectorSource(r.source);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const statusSub = simulator.onStatus(setStatus);

    const frameSub = simulator.subscribe((frame) => {
      setWin(frame.window);

      const ctx = { patient_ref: dataset.patient_ref, now: frame.now };
      const produced: SentinelEvent[] = [];
      for (const detect of detectorsRef.current) {
        try {
          produced.push(...detect(frame.window, ctx));
        } catch {
          // a misbehaving detector must not break the surface
        }
      }
      const fresh = produced.filter((e) => !seenRef.current.has(e.id));
      if (fresh.length > 0) {
        for (const e of fresh) seenRef.current.add(e.id);
        const enabled = isNetworkEnabled();
        setEvents((prev) => [
          ...fresh.map((event) => ({ event, sent: enabled })),
          ...prev,
        ]);
        if (enabled) {
          const piiCount = Math.max(
            0,
            ...fresh.map((e) => e.redaction.pii_types_removed.length),
          );
          flipPill(piiCount);
          for (const e of fresh) void postEvent(e);
        }
      }

      // local processing indicator
      setProcessing(true);
      if (procTimer.current !== null) window.clearTimeout(procTimer.current);
      procTimer.current = window.setTimeout(() => setProcessing(false), 700);
    });

    return () => {
      statusSub.unsubscribe();
      frameSub.unsubscribe();
      simulator.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simulator]);

  function flipPill(piiCount: number): void {
    setShared({ piiCount });
    if (sharedTimer.current !== null) window.clearTimeout(sharedTimer.current);
    sharedTimer.current = window.setTimeout(() => setShared(null), 3000);
  }

  function toggleAirplane(): void {
    const next = !airplane;
    setAirplane(next);
    setNetworkEnabled(!next);
  }

  function resetAll(): void {
    simulator.reset();
    seenRef.current.clear();
    setEvents([]);
    setWin(emptyWindow());
  }

  return (
    <main className="app">
      <header className="app-header">
        <div>
          <h1 className="app-title">eMed Sentinel — patient device</h1>
          <p className="app-subtitle">
            On-device signal watch · {dataset.patient_ref} · detectors:{" "}
            <span className="source-tag">{detectorSource}</span>
          </p>
        </div>
        <div className="header-right">
          <PrivacyPill
            processing={processing || status.playing}
            shared={shared}
          />
          <AirplaneToggle airplane={airplane} onToggle={toggleAirplane} />
        </div>
      </header>

      <section className="panel">
        <SimulatorControls
          status={status}
          onPlayPause={() => simulator.toggle()}
          onReset={resetAll}
          onSpeed={(s: SpeedPreset) => simulator.setSpeed(s)}
          onJumpDay9={() => simulator.jumpToDay(9)}
        />
      </section>

      <div className="grid">
        <div>
          <SignalTiles window={win} now={status.now} />
        </div>
        <section className="panel">
          <h2 className="panel__title">SentinelEvents ({events.length})</h2>
          <EventLog events={events} />
        </section>
      </div>

      <PipelinePanelMount />
    </main>
  );
}
