// Session 0 stub. Workstream C builds the patient-device surface here:
// signal-simulator.ts, detectors/, openmed-pipeline.ts, airplane-mode toggle,
// and the "quiet pulse" privacy pill (PRD §4 Workstream C, §6.3).
export function App() {
  return (
    <main style={{ fontFamily: "var(--font-body)", padding: "calc(var(--space) * 4)" }}>
      <h1 style={{ color: "var(--em-ink)" }}>eMed Sentinel — patient device</h1>
      <p style={{ color: "var(--em-muted)" }}>
        Scaffold ready. Simulator, detectors and on-device pipeline land here (Workstream C).
      </p>
    </main>
  );
}
