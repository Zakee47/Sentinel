// CardSpec generative-UI renderer (PRD P0-2, §6).
// Dependency-light: React + tokens.css + card.css only, so it mounts in both
// sentinel-web and as a Skybridge MCP App view.
import type { CardSpec } from "@sentinel/shared-types";
import {
  renderBlock,
  type ActionHandler,
  type CheckinHandler,
} from "./blocks.js";

export {
  TrendBlock,
  ActionBlock,
  GuidanceBlock,
  CheckinBlock,
  StatusBlock,
  CelebrateBlock,
  renderBlock,
} from "./blocks.js";
export type { ActionHandler, CheckinHandler } from "./blocks.js";

export type DailyCardProps = {
  spec: CardSpec;
  onAction?: ActionHandler;
  onCheckin?: CheckinHandler;
};

export function DailyCard({ spec, onAction, onCheckin }: DailyCardProps) {
  return (
    <section
      className="em-card"
      data-mood={spec.mood}
      aria-label={spec.greeting}
    >
      <h2 className="em-card-greeting">{spec.greeting}</h2>
      {spec.blocks.map((block, i) =>
        renderBlock(block, `${spec.card_id}-${i}`, { onAction, onCheckin })
      )}
    </section>
  );
}
