// /dev/cards review surface: all four fixture CardSpec states side by side.
import { DailyCard } from "@sentinel/card-ui";
import "@sentinel/card-ui/card.css";
import { CardSpecSchema } from "@sentinel/shared-types";
import steady from "../../../../fixtures/cards/steady.json";
import attention from "../../../../fixtures/cards/attention.json";
import attentionInClaude from "../../../../fixtures/cards/attention-in-claude.json";
import resolved from "../../../../fixtures/cards/resolved.json";

const STATES = [
  { name: "steady", raw: steady },
  { name: "attention", raw: attention },
  { name: "attention-in-claude", raw: attentionInClaude },
  { name: "resolved", raw: resolved },
];

export function DevCards() {
  return (
    <main
      style={{
        fontFamily: "var(--font-body)",
        background: "var(--em-paper)",
        minHeight: "100vh",
        padding: "calc(var(--space) * 4)",
      }}
    >
      <h1
        style={{
          fontFamily: "var(--font-display)",
          color: "var(--em-ink)",
          fontSize: 24,
          lineHeight: "32px",
        }}
      >
        Daily Card — fixture states
      </h1>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "calc(var(--space) * 4)",
          alignItems: "flex-start",
          marginTop: "calc(var(--space) * 3)",
        }}
      >
        {STATES.map(({ name, raw }) => {
          const spec = CardSpecSchema.parse(raw);
          return (
            <div key={name} style={{ width: 420 }}>
              <div
                style={{
                  fontFamily: "var(--font-data)",
                  fontSize: 12.5,
                  color: "var(--em-muted)",
                  marginBottom: "var(--space)",
                }}
              >
                {name}
              </div>
              <DailyCard
                spec={spec}
                onAction={(a) => console.log("action", a)}
                onCheckin={(c, answer) => console.log("checkin", c, answer)}
              />
            </div>
          );
        })}
      </div>
    </main>
  );
}
