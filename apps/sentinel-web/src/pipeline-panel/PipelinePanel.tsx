// Entity pipeline panel — demo beat 3 (PRD §6.4). The ONE dark surface.
// Left: transcript with live entity chips + struck-through PII.
// Right: emitted de-identified JSON, syntax-lit, redaction proof line highlighted.

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Entity } from "@sentinel/shared-types";
import {
  analyze,
  getPipelineStatus,
  onPipelineStatus,
  preloadModels,
  type AnalyzeResult,
  type PipelineStatus,
} from "../openmed-pipeline";
import "./pipeline-panel.css";

const FIXTURE_TRANSCRIPT =
  "yeah been queasy most evenings since the new pen, nearly skipped this week's jab, my head's been a bit thumpy in the mornings too";

const STAGGER_MS = 150;

type Segment =
  | { kind: "text"; text: string }
  | { kind: "entity"; text: string; label: Entity["label"]; order: number }
  | { kind: "pii"; text: string; type: string; order: number };

/** Build ordered display segments over the ORIGINAL text.
 *  Entity spans index into redactedText; map them back through the PII spans. */
function buildSegments(original: string, result: AnalyzeResult): Segment[] {
  // Piecewise map: redacted offset → original offset.
  const pieces: { redStart: number; redEnd: number; origStart: number; isPii: boolean; type?: string; origEnd: number }[] = [];
  let orig = 0;
  let red = 0;
  for (const s of result.piiSpans) {
    if (s.start > orig) {
      pieces.push({ redStart: red, redEnd: red + (s.start - orig), origStart: orig, origEnd: s.start, isPii: false });
      red += s.start - orig;
      orig = s.start;
    }
    const placeholder = `[REDACTED:${s.type}]`;
    pieces.push({ redStart: red, redEnd: red + placeholder.length, origStart: s.start, origEnd: s.end, isPii: true, type: s.type });
    red += placeholder.length;
    orig = s.end;
  }
  if (orig < original.length) {
    pieces.push({ redStart: red, redEnd: red + (original.length - orig), origStart: orig, origEnd: original.length, isPii: false });
  }

  const toOriginal = (redOffset: number): number => {
    for (const p of pieces) {
      if (redOffset >= p.redStart && redOffset <= p.redEnd) {
        return p.isPii ? p.origStart : p.origStart + (redOffset - p.redStart);
      }
    }
    return original.length;
  };

  type Mark =
    | { start: number; end: number; kind: "entity"; label: Entity["label"] }
    | { start: number; end: number; kind: "pii"; type: string };
  const marks: Mark[] = [
    ...result.piiSpans.map((s): Mark => ({ start: s.start, end: s.end, kind: "pii", type: s.type })),
    ...result.entities.map((e): Mark => ({
      start: toOriginal(e.span[0]),
      end: toOriginal(e.span[1]),
      kind: "entity",
      label: e.label,
    })),
  ].sort((a, b) => a.start - b.start);

  const segments: Segment[] = [];
  let cursor = 0;
  let order = 0;
  for (const m of marks) {
    if (m.start < cursor) continue;
    if (m.start > cursor) segments.push({ kind: "text", text: original.slice(cursor, m.start) });
    const text = original.slice(m.start, m.end);
    if (m.kind === "pii") segments.push({ kind: "pii", text, type: m.type, order: order++ });
    else segments.push({ kind: "entity", text, label: m.label, order: order++ });
    cursor = m.end;
  }
  if (cursor < original.length) segments.push({ kind: "text", text: original.slice(cursor) });
  return segments;
}

/** Minimal JSON syntax highlighter; marks the redaction proof line. */
function JsonView({ value }: { value: unknown }) {
  const html = useMemo(() => {
    const json = JSON.stringify(value, null, 2);
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const lit = esc(json).replace(
      /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b/g,
      (m, str, colon, num, kw) => {
        if (str != null) return colon != null ? `<span class="k">${str}</span>${colon}` : `<span class="s">${str}</span>`;
        if (num != null) return `<span class="n">${num}</span>`;
        return `<span class="n">${kw}</span>`;
      },
    );
    return lit
      .split("\n")
      .map((line) =>
        line.includes("pii_types_removed") || line.includes("bytes_left_device")
          ? `<span class="proof-line">${line}</span>`
          : line,
      )
      .join("\n");
  }, [value]);
  return <pre className="pp-json" aria-label="Emitted de-identified JSON" dangerouslySetInnerHTML={{ __html: html }} />;
}

function statusText(s: PipelineStatus): string {
  switch (s.state) {
    case "idle":
      return "rules engine · models not loaded";
    case "loading":
      return `loading models ${Math.round(s.progress * 100)}%`;
    case "ready":
      return `OpenMed ONNX · ${s.device}`;
    case "error":
      return "model load failed · rules fallback";
  }
}

export function PipelinePanel() {
  const [text, setText] = useState(FIXTURE_TRANSCRIPT);
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [analyzed, setAnalyzed] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<PipelineStatus>(getPipelineStatus());

  useEffect(() => onPipelineStatus(setStatus), []);

  const run = useCallback(async (input: string) => {
    setBusy(true);
    try {
      const r = await analyze(input);
      setResult(r);
      setAnalyzed(input);
    } finally {
      setBusy(false);
    }
  }, []);

  const segments = useMemo(
    () => (result ? buildSegments(analyzed, result) : []),
    [result, analyzed],
  );

  const emitted = useMemo(
    () =>
      result && {
        entities: result.entities,
        redactedText: result.redactedText,
        summary: result.summary,
        redaction: result.redaction,
      },
    [result],
  );

  return (
    <section className="pp-root" aria-label="On-device entity pipeline">
      <div className="pp-col">
        <div className="pp-header">
          <div>
            <h2 className="pp-title">Inside the machine</h2>
            <p className="pp-subtitle">OpenMed NER + PHI redaction — runs entirely on this device</p>
          </div>
          <span className="pp-status-pill">
            <span className={`pp-status-dot ${status.state}`} aria-hidden="true" />
            {statusText(status)}
          </span>
        </div>
        <textarea
          className="pp-textarea"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Transcript input"
          placeholder="Paste or dictate a voice-note transcript…"
        />
        <div className="pp-actions">
          <button className="pp-btn primary" onClick={() => void run(text)} disabled={busy}>
            {busy ? "Analyzing…" : "Analyze"}
          </button>
          <button className="pp-btn quiet" onClick={() => setText(FIXTURE_TRANSCRIPT)}>
            Load Sarah's voice note
          </button>
          <button
            className="pp-btn quiet"
            onClick={() => void preloadModels().catch(() => undefined)}
            disabled={status.state === "loading" || status.state === "ready"}
          >
            Load OpenMed models
          </button>
        </div>
        {result && (
          <p className="pp-transcript" aria-label="Transcript with highlighted entities">
            {segments.map((seg, i) => {
              if (seg.kind === "text") return <span key={i}>{seg.text}</span>;
              if (seg.kind === "pii")
                return (
                  <span key={i} className="pp-pii" style={{ animationDelay: `${seg.order * STAGGER_MS}ms` }}>
                    <span className="pp-pii-original">{seg.text}</span>
                    <span className="pp-pii-tag">[REDACTED:{seg.type}]</span>
                  </span>
                );
              return (
                <mark key={i} className={`pp-chip ${seg.label}`} style={{ animationDelay: `${seg.order * STAGGER_MS}ms` }}>
                  {seg.text}
                  <span className="pp-chip-label">{seg.label}</span>
                </mark>
              );
            })}
          </p>
        )}
      </div>
      <div className="pp-col">
        <div className="pp-header">
          <div>
            <h2 className="pp-title">Emitted payload</h2>
            <p className="pp-subtitle">the only bytes that ever leave — de-identified</p>
          </div>
        </div>
        {emitted ? (
          <>
            <JsonView value={emitted} />
            <p className="pp-proof-caption">
              ✓ {result!.redaction.pii_types_removed.length} PII type(s) removed · bytes_left_device: 0
            </p>
          </>
        ) : (
          <pre className="pp-json">{"// analyze a transcript to see the structured output"}</pre>
        )}
      </div>
    </section>
  );
}
