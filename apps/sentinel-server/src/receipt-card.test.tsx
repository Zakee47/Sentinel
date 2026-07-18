import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ReceiptCard, PendingReceipt } from "./receipt-card.js";

describe("ReceiptCard", () => {
  it("renders the gated receipt with title, lines and reference", () => {
    const html = renderToStaticMarkup(
      <ReceiptCard
        receipt={{
          title: "Dose-change request sent for review",
          status: "pending_clinician_review",
          lines: ["Current dose: 5mg — proposed: hold at 5mg."],
          reference: "q_abc123",
        }}
      />
    );
    expect(html).toContain("em-card");
    expect(html).toContain("Dose-change request sent for review");
    expect(html).toContain("nothing changes until a clinician approves");
    expect(html).toContain("Current dose: 5mg — proposed: hold at 5mg.");
    expect(html).toContain("ref q_abc123");
  });

  it("omits the reference caption when absent", () => {
    const html = renderToStaticMarkup(
      <ReceiptCard
        receipt={{ title: "Message sent to your care team", status: "queued", lines: [] }}
      />
    );
    expect(html).not.toContain("ref ");
  });

  it("renders a calm pending state", () => {
    const html = renderToStaticMarkup(<PendingReceipt message="Sending to your care team…" />);
    expect(html).toContain("em-card");
    expect(html).toContain("Sending to your care team…");
  });
});
