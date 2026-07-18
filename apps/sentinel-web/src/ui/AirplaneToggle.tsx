// Airplane-mode toggle (PRD §4 Workstream C task 4). When ON, fetch is blocked
// app-wide and raw series can never leave the browser.

export function AirplaneToggle({
  airplane,
  onToggle,
}: {
  airplane: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={`airplane${airplane ? " airplane--on" : ""}`}
      onClick={onToggle}
      aria-pressed={airplane}
      title={
        airplane
          ? "Airplane mode ON — network disabled, nothing leaves the device"
          : "Network enabled — de-identified summaries may be shared"
      }
    >
      <span className="airplane__icon" aria-hidden>
        {airplane ? "✈" : "☁"}
      </span>
      {airplane ? "Airplane mode" : "Network on"}
    </button>
  );
}
