import type { Key, ReactElement } from "react";
import type { CardBlock } from "@sentinel/shared-types";

type BlockOf<T extends CardBlock["type"]> = Extract<CardBlock, { type: T }>;

export type ActionHandler = (action: BlockOf<"action">) => void;
export type CheckinHandler = (
  checkin: BlockOf<"checkin">,
  answer: string
) => void;

/* ---------- trend ---------- */

const CHART_W = 360;
const CHART_H = 80;
const PAD = 6;

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = sorted[lo] ?? 0;
  const b = sorted[hi] ?? a;
  return a + (b - a) * (pos - lo);
}

export function TrendBlock({ block }: { block: BlockOf<"trend"> }) {
  const values = block.points.map((p) => p.v);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const y = (v: number) =>
    CHART_H - PAD - ((v - min) / span) * (CHART_H - PAD * 2);
  const x = (i: number) =>
    block.points.length > 1
      ? PAD + (i / (block.points.length - 1)) * (CHART_W - PAD * 2)
      : CHART_W / 2;
  const path = block.points
    .map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`)
    .join(" ");
  const sorted = [...values].sort((a, b) => a - b);
  const bandTop = y(quantile(sorted, 0.75));
  const bandBottom = y(quantile(sorted, 0.25));
  const last = block.points[block.points.length - 1];
  const arrow =
    block.direction === "up" ? "↑" : block.direction === "down" ? "↓" : "→";
  const label = block.annotation
    ? `${block.title}: ${block.annotation}`
    : block.title;
  return (
    <div className="em-trend">
      <h3 className="em-block-title">{block.title}</h3>
      <div className="em-trend-value">
        <span className="em-data">{last ? last.v : "—"}</span>
        <span className="em-trend-unit">
          {block.unit} {arrow}
        </span>
      </div>
      <svg
        className="em-trend-chart"
        viewBox={`0 0 ${CHART_W} ${CHART_H}`}
        role="img"
        aria-label={label}
      >
        <rect
          className="em-trend-band"
          x={0}
          y={bandTop}
          width={CHART_W}
          height={Math.max(bandBottom - bandTop, 0)}
        />
        <path className="em-trend-line" d={path} />
        {last ? (
          <circle
            className="em-trend-dot"
            cx={x(block.points.length - 1)}
            cy={y(last.v)}
            r={3}
          />
        ) : null}
      </svg>
      {block.annotation ? (
        <div className="em-trend-annotation">{block.annotation}</div>
      ) : null}
    </div>
  );
}

/* ---------- action ---------- */

export function ActionBlock({
  block,
  onAction,
}: {
  block: BlockOf<"action">;
  onAction?: ActionHandler;
}) {
  const aria = block.sublabel ? `${block.label} — ${block.sublabel}` : block.label;
  return (
    <button
      type="button"
      className={`em-action em-action--${block.style}`}
      aria-label={aria}
      onClick={() => onAction?.(block)}
    >
      {block.label}
      {block.sublabel ? (
        <span className="em-action-sublabel">{block.sublabel}</span>
      ) : null}
    </button>
  );
}

/* ---------- guidance ---------- */

const SOURCE_LABEL: Record<BlockOf<"guidance">["source"], string> = {
  care_plan: "From your care plan",
  clinician: "From your clinician",
  sentinel: "From Sentinel",
};

export function GuidanceBlock({ block }: { block: BlockOf<"guidance"> }) {
  return (
    <div className="em-guidance" role="note" aria-label={block.title}>
      <h3 className="em-block-title">{block.title}</h3>
      <p className="em-guidance-body">{block.body}</p>
      <span className="em-caption em-guidance-source">
        {SOURCE_LABEL[block.source]}
      </span>
    </div>
  );
}

/* ---------- checkin ---------- */

export function CheckinBlock({
  block,
  onCheckin,
}: {
  block: BlockOf<"checkin">;
  onCheckin?: CheckinHandler;
}) {
  return (
    <div
      className="em-checkin"
      role="group"
      aria-label={block.question}
    >
      <h3 className="em-block-title">{block.question}</h3>
      <div className="em-checkin-options">
        {block.options.map((option) => (
          <button
            key={option}
            type="button"
            className="em-checkin-option"
            onClick={() => onCheckin?.(block, option)}
          >
            {option}
          </button>
        ))}
      </div>
      {block.free_voice ? (
        <button
          type="button"
          className="em-action em-action--quiet em-checkin-voice"
          aria-label="Send a voice note instead"
          onClick={() => onCheckin?.(block, "__voice_note__")}
        >
          Or send a voice note
        </button>
      ) : null}
    </div>
  );
}

/* ---------- status ---------- */

const STATE_LABEL: Record<BlockOf<"status">["state"], string> = {
  pending: "Pending review",
  approved: "Approved",
  arriving: "Arriving",
  done: "Done",
};

export function StatusBlock({ block }: { block: BlockOf<"status"> }) {
  return (
    <div
      className="em-status"
      role="status"
      aria-label={`${block.label}: ${STATE_LABEL[block.state]}`}
    >
      <div className="em-status-row">
        <span className="em-status-label">{block.label}</span>
        <span className="em-status-chip" data-state={block.state}>
          {STATE_LABEL[block.state]}
        </span>
      </div>
      {block.detail ? <p className="em-status-detail">{block.detail}</p> : null}
    </div>
  );
}

/* ---------- celebrate ---------- */

export function CelebrateBlock({ block }: { block: BlockOf<"celebrate"> }) {
  return (
    <div className="em-celebrate" aria-label={block.headline}>
      <svg
        className="em-celebrate-tick"
        width="28"
        height="28"
        viewBox="0 0 28 28"
        aria-hidden="true"
      >
        <path d="M6 15 L12 21 L22 8" />
      </svg>
      <div>
        <h3 className="em-celebrate-headline">{block.headline}</h3>
        <p className="em-celebrate-body">{block.body}</p>
      </div>
    </div>
  );
}

/* ---------- exhaustive registry ---------- */

export function renderBlock(
  block: CardBlock,
  key: Key,
  handlers?: { onAction?: ActionHandler; onCheckin?: CheckinHandler }
): ReactElement {
  switch (block.type) {
    case "trend":
      return <TrendBlock key={key} block={block} />;
    case "action":
      return <ActionBlock key={key} block={block} onAction={handlers?.onAction} />;
    case "guidance":
      return <GuidanceBlock key={key} block={block} />;
    case "checkin":
      return (
        <CheckinBlock key={key} block={block} onCheckin={handlers?.onCheckin} />
      );
    case "status":
      return <StatusBlock key={key} block={block} />;
    case "celebrate":
      return <CelebrateBlock key={key} block={block} />;
    default: {
      const exhaustive: never = block;
      throw new Error(`Unknown CardBlock type: ${JSON.stringify(exhaustive)}`);
    }
  }
}
