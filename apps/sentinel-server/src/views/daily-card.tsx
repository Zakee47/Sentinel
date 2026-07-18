import "@/index.css";
import "@sentinel/card-ui/card.css";
import type { CardSpec } from "@sentinel/shared-types";
import { DailyCard } from "@sentinel/card-ui";
import { useToolInfo } from "../helpers.js";

export default function DailyCardView() {
  const { input, isPending, responseMetadata } = useToolInfo<"get_care_plan">();

  if (isPending) {
    return <div>Loading the Daily Card for {input?.patient_ref ?? "the patient"}…</div>;
  }

  const card = (responseMetadata as { card?: CardSpec } | undefined)?.card;
  if (!card) {
    return <div>No Daily Card available yet.</div>;
  }

  return <DailyCard spec={card} />;
}
