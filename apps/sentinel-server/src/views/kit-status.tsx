import "@/index.css";
import "@sentinel/card-ui/card.css";
import { useToolInfo } from "../helpers.js";
import { PendingReceipt, ReceiptCard, type Receipt } from "../receipt-card.js";

export default function KitStatusView() {
  const { isPending, responseMetadata } = useToolInfo<"order_test_kit">();

  if (isPending) {
    return <PendingReceipt message="Drafting the kit order for your care team…" />;
  }

  const receipt = (responseMetadata as { receipt?: Receipt } | undefined)?.receipt;
  if (!receipt) {
    return <PendingReceipt message="No request details available." />;
  }

  return <ReceiptCard receipt={receipt} />;
}
