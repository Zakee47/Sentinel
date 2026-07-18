// Simulator controls: play/pause, speed (1x/60x/instant), reset, jump to day 9.
import type { SimulatorStatus, SpeedPreset } from "../signal-simulator.js";

const SPEEDS: SpeedPreset[] = ["1x", "60x", "instant"];

export function SimulatorControls({
  status,
  onPlayPause,
  onReset,
  onSpeed,
  onJumpDay9,
}: {
  status: SimulatorStatus;
  onPlayPause: () => void;
  onReset: () => void;
  onSpeed: (s: SpeedPreset) => void;
  onJumpDay9: () => void;
}) {
  return (
    <div className="controls">
      <button
        type="button"
        className="btn btn--primary"
        onClick={onPlayPause}
        style={{ minWidth: 96 }}
      >
        {status.playing ? "❚❚ Pause" : "▶ Play"}
      </button>

      <div className="controls__group" role="group" aria-label="Replay speed">
        {SPEEDS.map((s) => (
          <button
            key={s}
            type="button"
            className={`seg-btn${status.speed === s ? " seg-btn--active" : ""}`}
            onClick={() => onSpeed(s)}
            aria-pressed={status.speed === s}
          >
            {s}
          </button>
        ))}
      </div>

      <button type="button" className="btn btn--accent" onClick={onJumpDay9}>
        Jump to day 9
      </button>
      <button type="button" className="btn" onClick={onReset}>
        Reset
      </button>

      <div className="controls__clock">
        <span className="controls__day">Day {status.simDay}/9</span>
        <span>{new Date(status.now).toLocaleString()}</span>
        <span>
          {status.emittedCount}/{status.totalCount}
        </span>
        <span className="progress" aria-hidden>
          <span
            className="progress__bar"
            style={{ width: `${Math.round(status.progress * 100)}%` }}
          />
        </span>
      </div>
    </div>
  );
}
