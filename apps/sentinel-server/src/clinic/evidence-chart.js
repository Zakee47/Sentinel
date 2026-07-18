// <EvidenceChart/> — stacked three-lane timeline sharing ONE time axis.
// Lane 1: BP mornings. Lane 2: glucose. Lane 3: weight + adherence markers.
// Event annotations are pinned as vertical lines that cross all lanes, so the
// Act 1/2/3 signals are visibly aligned in time. Pure module: (evidence) -> SVG string.

const LANES = [
  { metric: "bp_systolic", label: "BP mornings", unit: "mmHg", band: [90, 140] },
  { metric: "glucose_mmol", label: "Glucose", unit: "mmol/L", band: [3.9, 10.0] },
  { metric: "weight_kg", label: "Weight / adherence", unit: "kg", band: null },
];

const EVENT_LABELS = {
  bp_pattern: "BP morning surge",
  glucose_pattern: "Dawn glucose rise",
  disengagement_pattern: "Dose gap + fade",
  side_effect: "Voice note: nausea",
  symptom_report: "Symptom report",
  adherence_gap: "Adherence gap",
  measurement: "Measurement",
};

export function timeDomain(charts, events) {
  const ts = [];
  for (const c of charts) for (const p of c.points) ts.push(Date.parse(p.t));
  for (const e of events) ts.push(Date.parse(e.created_at));
  if (ts.length === 0) return [0, 1];
  const min = Math.min(...ts);
  const max = Math.max(...ts);
  return min === max ? [min - 1, max + 1] : [min, max];
}

export function xScale(t, domain, x0, width) {
  const [min, max] = domain;
  return x0 + ((Date.parse(t) - min) / (max - min)) * width;
}

export function yScale(v, vmin, vmax, yTop, height) {
  if (vmax === vmin) return yTop + height / 2;
  return yTop + (1 - (v - vmin) / (vmax - vmin)) * height;
}

export function valueRange(points, pad = 0.12) {
  let min = Infinity;
  let max = -Infinity;
  for (const p of points) {
    if (p.v < min) min = p.v;
    if (p.v > max) max = p.v;
  }
  if (!isFinite(min)) return [0, 1];
  const span = max - min || 1;
  return [min - span * pad, max + span * pad];
}

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function dayTicks(domain) {
  const ticks = [];
  const d = new Date(domain[0]);
  d.setUTCHours(0, 0, 0, 0);
  for (let t = d.getTime(); t <= domain[1]; t += 86400000) {
    if (t >= domain[0]) ticks.push(t);
  }
  return ticks;
}

const FMT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function renderEvidenceChart(evidence, opts = {}) {
  const width = opts.width ?? 920;
  const laneH = opts.laneHeight ?? 110;
  const laneGap = 26;
  const padL = 56;
  const padR = 16;
  const padT = 52;
  const plotW = width - padL - padR;
  const legendH = 18 * Math.max(1, evidence.events.length) + 10;
  const height = padT + LANES.length * (laneH + laneGap) + 28 + legendH;
  const domain = timeDomain(evidence.charts, evidence.events);

  const parts = [];
  parts.push(
    `<svg class="evidence-chart" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Fused evidence timeline: blood pressure mornings, glucose, and weight with adherence, aligned on one time axis" font-family="var(--font-body)">`
  );

  // shared day ticks
  const ticks = dayTicks(domain);
  for (const t of ticks) {
    const x = xScale(new Date(t).toISOString(), domain, padL, plotW);
    const axisBottom = padT + LANES.length * (laneH + laneGap) - laneGap;
    parts.push(`<line x1="${x}" y1="${padT}" x2="${x}" y2="${axisBottom + 6}" stroke="var(--em-line)" stroke-width="1"/>`);
    parts.push(`<text x="${x}" y="${axisBottom + 20}" font-size="11" fill="var(--em-muted)" text-anchor="middle" font-family="var(--font-data)">${esc(FMT.format(t))}</text>`);
  }

  LANES.forEach((lane, i) => {
    const yTop = padT + i * (laneH + laneGap);
    const chart = evidence.charts.find((c) => c.metric === lane.metric);
    const points = chart ? chart.points : [];
    const [vmin, vmax] = valueRange(points);

    parts.push(`<text x="${padL}" y="${yTop - 8}" font-size="12" font-weight="600" fill="var(--em-ink)">${esc(lane.label)}</text>`);
    parts.push(`<text x="${width - padR}" y="${yTop - 8}" font-size="11" fill="var(--em-muted)" text-anchor="end" font-family="var(--font-data)">${esc(lane.unit)}</text>`);
    parts.push(`<rect x="${padL}" y="${yTop}" width="${plotW}" height="${laneH}" fill="var(--em-surface)" stroke="var(--em-line)" rx="6"/>`);

    // in-range band at 6% opacity positive (PRD §6.4)
    if (lane.band) {
      const [b0, b1] = lane.band;
      const yb1 = Math.max(yTop, Math.min(yTop + laneH, yScale(b1, vmin, vmax, yTop, laneH)));
      const yb0 = Math.max(yTop, Math.min(yTop + laneH, yScale(b0, vmin, vmax, yTop, laneH)));
      if (yb0 > yb1) {
        parts.push(`<rect x="${padL}" y="${yb1}" width="${plotW}" height="${yb0 - yb1}" fill="var(--em-positive)" opacity="0.06"/>`);
      }
    }

    if (points.length > 0) {
      const path = points
        .map((p, j) => `${j === 0 ? "M" : "L"}${xScale(p.t, domain, padL, plotW).toFixed(1)},${yScale(p.v, vmin, vmax, yTop, laneH).toFixed(1)}`)
        .join(" ");
      parts.push(`<path d="${path}" fill="none" stroke="var(--em-primary)" stroke-width="1.6"/>`);
      // dots for sparse series
      if (points.length <= 24) {
        for (const p of points) {
          parts.push(`<circle cx="${xScale(p.t, domain, padL, plotW).toFixed(1)}" cy="${yScale(p.v, vmin, vmax, yTop, laneH).toFixed(1)}" r="3" fill="var(--em-primary)"/>`);
        }
      }
      const last = points[points.length - 1];
      const lx = Math.min(xScale(last.t, domain, padL, plotW) + 6, padL + plotW - 34);
      parts.push(`<text x="${lx}" y="${yScale(last.v, vmin, vmax, yTop, laneH).toFixed(1)}" font-size="11" fill="var(--em-muted)" font-family="var(--font-data)">${esc(last.v)}</text>`);
    }

    // adherence markers in the weight lane: dose gap + logging stop from events
    if (lane.metric === "weight_kg") {
      for (const e of evidence.events) {
        if (e.kind !== "disengagement_pattern" && e.kind !== "adherence_gap") continue;
        const x = xScale(e.created_at, domain, padL, plotW);
        parts.push(`<line x1="${x}" y1="${yTop + laneH - 22}" x2="${x}" y2="${yTop + laneH - 4}" stroke="var(--em-accent)" stroke-width="2"/>`);
        parts.push(`<text x="${x}" y="${yTop + laneH - 26}" font-size="10" fill="var(--em-accent)" text-anchor="middle" font-family="var(--font-data)">dose ×</text>`);
      }
      if (points.length > 0) {
        const lastLog = points[points.length - 1];
        const xStop = xScale(lastLog.t, domain, padL, plotW);
        const xEnd = padL + plotW;
        if (xEnd - xStop > 12) {
          parts.push(`<rect x="${xStop}" y="${yTop}" width="${xEnd - xStop}" height="${laneH}" fill="var(--em-accent)" opacity="0.05"/>`);
          parts.push(`<text x="${(xStop + xEnd) / 2}" y="${yTop + 16}" font-size="10" fill="var(--em-accent)" text-anchor="middle" font-family="var(--font-data)">logging stopped</text>`);
        }
      }
    }
  });

  // event annotations pinned ACROSS all lanes — the fused-evidence claim.
  // Numbered pins + legend so clustered events stay readable.
  const lanesBottom = padT + LANES.length * (laneH + laneGap) - laneGap;
  const sorted = [...evidence.events].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  let prevX = -Infinity;
  let prevRow = 1;
  sorted.forEach((e, i) => {
    const x = xScale(e.created_at, domain, padL, plotW);
    const row = x - prevX < 20 && prevRow === 0 ? 1 : 0; // stagger pins that land close together
    const cy = padT - 12 - row * 19;
    prevX = x;
    prevRow = row;
    parts.push(`<line x1="${x}" y1="${cy + 8}" x2="${x}" y2="${lanesBottom}" stroke="var(--em-accent)" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.85"/>`);
    parts.push(`<circle cx="${x}" cy="${cy}" r="8" fill="var(--em-accent)"/>`);
    parts.push(`<text x="${x}" y="${cy + 3.5}" font-size="10" font-weight="600" fill="var(--em-surface)" text-anchor="middle" font-family="var(--font-data)">${i + 1}</text>`);
  });
  const legendY = lanesBottom + 34;
  const timeFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  sorted.forEach((e, i) => {
    const y = legendY + 4 + i * 18;
    const label = EVENT_LABELS[e.kind] ?? e.kind;
    parts.push(`<circle cx="${padL + 8}" cy="${y - 4}" r="7" fill="var(--em-accent)"/>`);
    parts.push(`<text x="${padL + 8}" y="${y - 0.5}" font-size="10" font-weight="600" fill="var(--em-surface)" text-anchor="middle" font-family="var(--font-data)">${i + 1}</text>`);
    parts.push(`<text x="${padL + 22}" y="${y}" font-size="11.5" fill="var(--em-ink)">${esc(label)}</text>`);
    parts.push(`<text x="${padL + 200}" y="${y}" font-size="11" fill="var(--em-muted)" font-family="var(--font-data)">${esc(timeFmt.format(Date.parse(e.created_at)))}</text>`);
  });

  parts.push("</svg>");
  return parts.join("");
}
