import type { CardSpec } from "@sentinel/shared-types";
import { loadCards, type CardState } from "./fixtures.js";

// Daily Card state machine (P0-2 canned states). Attention on any non-info
// SentinelEvent; resolved when the clinician approves/adjusts the queue item.

const cards = loadCards();
let state: CardState = "steady";

export const getCardState = (): CardState => state;

export const setCardState = (next: string): CardState | undefined => {
  if (!(next in cards)) return undefined;
  state = next as CardState;
  return state;
};

export const currentCard = (): CardSpec => cards[state];

export const cardFor = (s: CardState): CardSpec => cards[s];
