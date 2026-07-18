import "@/index.css";
import type { CardSpec } from "@sentinel/shared-types";
import { useToolInfo } from "../helpers.js";

// The @sentinel/card-ui renderer is built in parallel by Workstream B.
// Once it exports the real <DailyCard/>, swap the placeholder below for:
//   import { DailyCard } from "@sentinel/card-ui";
// and replace <CardSpecFallback spec={card} /> with <DailyCard spec={card} />.

function CardSpecFallback({ spec }: { spec: CardSpec }) {
  return (
    <section
      style={{
        maxWidth: 480,
        background: "var(--em-surface)",
        border: "1px solid var(--em-line)",
        borderRadius: "var(--radius)",
        boxShadow: "var(--shadow)",
        padding: "calc(var(--space, 8px) * 3)",
      }}
      aria-label={spec.greeting}
    >
      <h2 style={{ fontFamily: "var(--font-display)", color: "var(--em-ink)", marginTop: 0 }}>
        {spec.greeting}
      </h2>
      <p style={{ color: "var(--em-ink-soft, var(--em-ink))", fontSize: 13 }}>
        mood: {spec.mood} · generated {spec.generated_at}
      </p>
      <pre
        style={{
          fontFamily: "var(--font-data, monospace)",
          fontSize: 12,
          overflowX: "auto",
          background: "var(--em-bg)",
          padding: 12,
          borderRadius: "var(--radius)",
        }}
      >
        {JSON.stringify(spec, null, 2)}
      </pre>
    </section>
  );
}

export default function DailyCardView() {
  const { input, isPending, responseMetadata } = useToolInfo<"get_care_plan">();

  if (isPending) {
    return <div>Loading the Daily Card for {input?.patient_ref ?? "the patient"}…</div>;
  }

  const card = (responseMetadata as { card?: CardSpec } | undefined)?.card;
  if (!card) {
    return <div>No Daily Card available yet.</div>;
  }

  return <CardSpecFallback spec={card} />;
}
