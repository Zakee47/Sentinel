import "@/index.css";
import "@sentinel/card-ui/card.css";
import { useToolInfo } from "../helpers.js";
import { PendingReceipt, ReceiptCard, type Receipt } from "../receipt-card.js";

export default function TitrationStatusView() {
  const { isPending, responseMetadata } = useToolInfo<"request_titration">();

  if (isPending) {
    return <PendingReceipt message="Sending your dose-change request to your care team…" />;
  }

  const receipt = (responseMetadata as { receipt?: Receipt } | undefined)?.receipt;
  if (!receipt) {
    return <PendingReceipt message="No request details available." />;
  }

  return <ReceiptCard receipt={receipt} />;
}
