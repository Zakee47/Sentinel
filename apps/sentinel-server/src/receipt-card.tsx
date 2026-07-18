export type Receipt = {
  title: string;
  status: string;
  lines: string[];
  reference?: string;
};

export function PendingReceipt({ message }: { message: string }) {
  return (
    <section className="em-card" data-mood="steady" aria-busy="true">
      <p style={{ color: "var(--em-muted)", fontSize: 14, margin: 0 }}>{message}</p>
    </section>
  );
}

export function ReceiptCard({ receipt }: { receipt: Receipt }) {
  return (
    <section className="em-card" data-mood="steady" aria-label={receipt.title}>
      <h2 className="em-card-greeting">{receipt.title}</h2>
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          fontSize: 12.5,
          lineHeight: "18px",
          padding: "5px 12px",
          borderRadius: "var(--radius-pill)",
          background: "color-mix(in srgb, var(--em-positive) 8%, var(--em-surface))",
          color: "var(--em-positive)",
          border: "1px solid color-mix(in srgb, var(--em-positive) 25%, var(--em-line))",
          alignSelf: "flex-start",
          fontWeight: 600,
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: 7,
            height: 7,
            borderRadius: "50%",
            background: "var(--em-positive)",
            display: "inline-block",
          }}
        />
        With your care team — nothing changes until a clinician approves
      </span>
      <div>
        {receipt.lines.map((line, i) => (
          <p
            key={i}
            style={{ color: "var(--em-ink)", fontSize: 15, lineHeight: "24px", margin: "4px 0" }}
          >
            {line}
          </p>
        ))}
      </div>
      {receipt.reference && (
        <p
          className="em-caption"
          style={{ fontFamily: "var(--font-data)", margin: 0 }}
        >
          ref {receipt.reference}
        </p>
      )}
    </section>
  );
}
