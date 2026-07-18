// Live tiles for the five aligned series (PRD §4 Workstream C task 2/§6.4).
import type { SignalWindow } from "../signals.js";
import { Sparkline } from "./Sparkline.js";

function last<T>(arr: T[]): T | undefined {
  return arr.length ? arr[arr.length - 1] : undefined;
}

function hoursSince(iso: string | undefined, nowIso: string): number {
  if (!iso) return Infinity;
  return (Date.parse(nowIso) - Date.parse(iso)) / (60 * 60 * 1000);
}

function downsample(values: number[], max = 60): number[] {
  if (values.length <= max) return values;
  const step = Math.ceil(values.length / max);
  const out: number[] = [];
  for (let i = 0; i < values.length; i += step) out.push(values[i]!);
  return out;
}

export function SignalTiles({
  window: win,
  now,
}: {
  window: SignalWindow;
  now: string;
}) {
  const mornings = win.bp.filter((b) => b.context === "morning");
  const lastBp = last(win.bp);
  const lastMorning = last(mornings);
  const bpFlag = !!lastMorning && lastMorning.systolic >= 150;

  const lastCgm = last(win.cgm);
  const cgmSpark = downsample(win.cgm.map((c) => c.v));

  const lastWeight = last(win.weight);
  const weightStaleH = hoursSince(lastWeight?.t, now);
  const weightStale = weightStaleH >= 72;

  const tirzeDoses = win.dose_log.filter((d) => d.medication === "tirzepatide");
  const lastTirze = last(tirzeDoses);
  const doseUnconfirmed = !!lastTirze && !lastTirze.confirmed;

  const lastAct = last(win.activity);
  const actValues = win.activity.map((a) => a.steps);
  let actDrop = 0;
  if (actValues.length >= 4) {
    const base =
      actValues.slice(0, -3).reduce((s, v) => s + v, 0) /
      Math.max(1, actValues.length - 3);
    const recent = actValues.slice(-3).reduce((s, v) => s + v, 0) / 3;
    actDrop = base > 0 ? 1 - recent / base : 0;
  }

  return (
    <div className="tiles">
      {/* Blood pressure */}
      <div className="tile">
        <div className="tile__label">
          <span>Blood pressure</span>
          <span className="tile__meta">morning</span>
        </div>
        <div className="tile__value">
          {lastMorning
            ? `${lastMorning.systolic}/${lastMorning.diastolic}`
            : lastBp
              ? `${lastBp.systolic}/${lastBp.diastolic}`
              : "—"}
          <span className="tile__unit">mmHg</span>
        </div>
        <div
          style={{ color: bpFlag ? "var(--em-accent)" : "var(--em-primary)" }}
        >
          <Sparkline values={mornings.map((m) => m.systolic)} />
        </div>
        <div className={`tile__meta${bpFlag ? " tile__meta--flag" : ""}`}>
          {bpFlag ? "morning surge" : `${mornings.length} mornings`}
        </div>
      </div>

      {/* CGM */}
      <div className="tile">
        <div className="tile__label">
          <span>Glucose (CGM)</span>
          <span className="tile__meta">{win.cgm.length} pts</span>
        </div>
        <div className="tile__value">
          {lastCgm ? lastCgm.v.toFixed(1) : "—"}
          <span className="tile__unit">mmol/L</span>
        </div>
        <div style={{ color: "var(--em-primary)" }}>
          <Sparkline values={cgmSpark} />
        </div>
        <div className="tile__meta">5-min interval</div>
      </div>

      {/* Weight */}
      <div className={`tile${weightStale ? " tile--muted" : ""}`}>
        <div className="tile__label">
          <span>Weight</span>
          <span className="tile__meta">{win.weight.length} logs</span>
        </div>
        <div className="tile__value">
          {lastWeight ? lastWeight.v.toFixed(1) : "—"}
          <span className="tile__unit">kg</span>
        </div>
        <div style={{ color: "var(--em-positive)" }}>
          <Sparkline values={win.weight.map((w) => w.v)} />
        </div>
        <div className={`tile__meta${weightStale ? " tile__meta--flag" : ""}`}>
          {win.weight.length === 0
            ? "no logs yet"
            : weightStale
              ? `no log ${Math.floor(weightStaleH / 24)}d`
              : "logging on track"}
        </div>
      </div>

      {/* Dose log */}
      <div className="tile">
        <div className="tile__label">
          <span>Dose log</span>
          <span className="tile__meta">Mounjaro</span>
        </div>
        <div className="tile__value">
          {lastTirze ? lastTirze.dose : "—"}
          <span className="tile__unit">
            {lastTirze ? (lastTirze.confirmed ? "confirmed" : "unconfirmed") : ""}
          </span>
        </div>
        <div className="tile__meta">
          {win.dose_log.filter((d) => d.confirmed).length}/{win.dose_log.length}{" "}
          confirmed
        </div>
        <div
          className={`tile__meta${doseUnconfirmed ? " tile__meta--flag" : ""}`}
        >
          {doseUnconfirmed ? "dose window passed" : "weekly injection"}
        </div>
      </div>

      {/* Activity */}
      <div className="tile">
        <div className="tile__label">
          <span>Activity</span>
          <span className="tile__meta">daily steps</span>
        </div>
        <div className="tile__value">
          {lastAct ? lastAct.steps.toLocaleString() : "—"}
          <span className="tile__unit">steps</span>
        </div>
        <div
          style={{
            color: actDrop >= 0.3 ? "var(--em-accent)" : "var(--em-primary)",
          }}
        >
          <Sparkline values={actValues} />
        </div>
        <div
          className={`tile__meta${actDrop >= 0.3 ? " tile__meta--flag" : ""}`}
        >
          {actDrop >= 0.3 ? `down ~${Math.round(actDrop * 100)}%` : "steady"}
        </div>
      </div>
    </div>
  );
}
