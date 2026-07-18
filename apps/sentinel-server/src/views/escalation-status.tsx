import "@/index.css";
import "@sentinel/card-ui/card.css";
import { useToolInfo } from "../helpers.js";
import { PendingReceipt, ReceiptCard, type Receipt } from "../receipt-card.js";

export default function EscalationStatusView() {
  const { isPending, responseMetadata } = useToolInfo<"escalate_to_clinician">();

  if (isPending) {
    return <PendingReceipt message="Sending your message to the care team…" />;
  }

  const receipt = (responseMetadata as { receipt?: Receipt } | undefined)?.receipt;
  if (!receipt) {
    return <PendingReceipt message="No request details available." />;
  }

  return <ReceiptCard receipt={receipt} />;
}
