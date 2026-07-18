// The "quiet pulse" privacy pill — the signature element (PRD §6.3).
// Persistent header pill, mono type, "0 bytes left this device". Dot pulses in
// --em-positive while local processing runs; flips for 3s to
// "Summary shared — identifiers removed" (+ PII count) on a de-identified POST.
// Motion respects prefers-reduced-motion (handled in app.css).

export interface PillShared {
  piiCount: number;
}

export function PrivacyPill({
  processing,
  shared,
}: {
  processing: boolean;
  shared: PillShared | null;
}) {
  if (shared) {
    return (
      <div
        className="privacy-pill privacy-pill--shared"
        role="status"
        aria-live="polite"
      >
        <span className="privacy-pill__dot" />
        <span>
          Summary shared — identifiers removed
          <span className="privacy-pill__count">
            {" "}
            ({shared.piiCount} PII {shared.piiCount === 1 ? "type" : "types"}{" "}
            stripped)
          </span>
        </span>
      </div>
    );
  }
  return (
    <div
      className={`privacy-pill${processing ? " privacy-pill--processing" : ""}`}
      role="status"
      aria-live="polite"
      title="Raw signals stay in this browser. Only de-identified summaries ever leave."
    >
      <span className="privacy-pill__dot" />
      <span>0 bytes left this device</span>
    </div>
  );
}
