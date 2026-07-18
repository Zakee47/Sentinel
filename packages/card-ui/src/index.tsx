// Session 0 stub. Workstream B builds the full CardSpec renderer here:
// component registry for every CardBlock type, styled via tokens.css (PRD §4 B task 1-2).
import type { CardSpec } from "@sentinel/shared-types";

export function DailyCard({ spec }: { spec: CardSpec }) {
  return (
    <section
      style={{
        maxWidth: 420,
        background: "var(--em-surface)",
        borderRadius: "var(--radius)",
        boxShadow: "var(--shadow)",
        border: "1px solid var(--em-line)",
        padding: "calc(var(--space) * 3)",
      }}
      aria-label={spec.greeting}
    >
      <h2 style={{ fontFamily: "var(--font-display)", color: "var(--em-ink)" }}>
        {spec.greeting}
      </h2>
      <pre style={{ fontFamily: "var(--font-data)", fontSize: 12, overflowX: "auto" }}>
        {JSON.stringify(spec.blocks, null, 2)}
      </pre>
    </section>
  );
}
