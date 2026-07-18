import "@/index.css";
import "@sentinel/card-ui/card.css";
import { useToolInfo } from "../helpers.js";

type Receipt = {
  title: string;
  status: string;
  lines: string[];
};

export default function ActionStatusView() {
  const { isPending, responseMetadata } = useToolInfo<"request_titration">();

  if (isPending) {
    return <div>Sending to your care team…</div>;
  }

  const receipt = (responseMetadata as { receipt?: Receipt } | undefined)?.receipt;
  if (!receipt) {
    return <div>No request details available.</div>;
  }

  return (
    <section className="em-card" data-mood="steady" aria-label={receipt.title}>
      <h2 className="em-card-greeting">{receipt.title}</h2>
      <span
        style={{
          display: "inline-block",
          fontSize: 12,
          padding: "4px 12px",
          borderRadius: "var(--radius-pill, 999px)",
          background: "var(--em-positive-soft, #ecfdf5)",
          color: "var(--em-ink)",
          border: "1px solid var(--em-line, #dde)",
          marginBottom: 10,
        }}
      >
        With your care team — nothing changes until a clinician approves
      </span>
      {receipt.lines.map((line, i) => (
        <p key={i} style={{ color: "var(--em-ink)", fontSize: 14, margin: "4px 0" }}>
          {line}
        </p>
      ))}
    </section>
  );
}
