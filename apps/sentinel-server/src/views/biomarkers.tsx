import "@/index.css";
import "@sentinel/card-ui/card.css";
import type { Chart, InterpretBiomarkersOutput } from "@sentinel/shared-types";
import { useToolInfo } from "../helpers.js";

const METRIC_LABEL: Record<Chart["metric"], string> = {
  glucose_mmol: "Glucose (mmol/L)",
  bp_systolic: "Blood pressure — systolic (mmHg)",
  weight_kg: "Weight (kg)",
};

const FLAG_LABEL: Record<string, string> = {
  bp_pattern: "Morning BP pattern",
  glucose_pattern: "Early-morning glucose rise",
  disengagement_pattern: "Logging paused",
  adherence_gap: "Dose not confirmed",
};

function Sparkline({ chart }: { chart: Chart }) {
  const pts = chart.points;
  if (pts.length < 2) return null;
  const vs = pts.map((p) => p.v);
  const min = Math.min(...vs);
  const max = Math.max(...vs);
  const range = max - min || 1;
  const w = 360;
  const h = 56;
  const d = pts
    .map((p, i) => {
      const x = (i / (pts.length - 1)) * w;
      const y = h - ((p.v - min) / range) * (h - 8) - 4;
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <div style={{ marginBottom: 12 }}>
      <div
        style={{
          fontFamily: "var(--font-data, monospace)",
          fontSize: 11,
          color: "var(--em-muted, #667)",
          display: "flex",
          justifyContent: "space-between",
        }}
      >
        <span>{METRIC_LABEL[chart.metric]}</span>
        <span>
          {min.toFixed(1)}–{max.toFixed(1)}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        width="100%"
        height={h}
        role="img"
        aria-label={METRIC_LABEL[chart.metric]}
      >
        <path
          d={d}
          fill="none"
          stroke="var(--em-primary, #123c63)"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

export default function BiomarkersView() {
  const { isPending, responseMetadata } = useToolInfo<"interpret_biomarkers">();

  if (isPending) {
    return <div>Reading the last few days of biomarkers…</div>;
  }

  const result = (responseMetadata as { result?: InterpretBiomarkersOutput } | undefined)
    ?.result;
  if (!result) {
    return <div>No biomarker interpretation available yet.</div>;
  }

  const mood = result.flags.length > 0 ? "attention" : "steady";

  return (
    <section className="em-card" data-mood={mood} aria-label="Biomarker summary">
      <h2 className="em-card-greeting">{result.headline}</h2>
      <p style={{ color: "var(--em-ink)", fontSize: 15, lineHeight: "24px", margin: 0 }}>
        {result.detail}
      </p>
      {result.flags.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "8px 0 14px" }}>
          {result.flags.map((f) => (
            <span
              key={f}
              style={{
                fontSize: 12.5,
                lineHeight: "18px",
                padding: "4px 12px",
                borderRadius: "var(--radius-pill, 999px)",
                background: "color-mix(in srgb, var(--em-accent) 10%, var(--em-surface))",
                color: "var(--em-ink)",
                border: "1px solid color-mix(in srgb, var(--em-accent) 30%, var(--em-line))",
              }}
            >
              {FLAG_LABEL[f] ?? f}
            </span>
          ))}
        </div>
      )}
      {result.charts.map((c) => (
        <Sparkline key={c.metric} chart={c} />
      ))}
    </section>
  );
}
