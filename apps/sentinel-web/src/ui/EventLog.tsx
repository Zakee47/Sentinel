// Event log — typed SentinelEvents emitted by detectors (PRD §5.1).
import type { SentinelEvent } from "@sentinel/shared-types";

export interface LoggedEvent {
  event: SentinelEvent;
  sent: boolean; // POSTed (network on) vs held on-device (airplane mode)
}

function timeLabel(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function EventLog({ events }: { events: LoggedEvent[] }) {
  if (events.length === 0) {
    return (
      <div className="eventlog__empty">
        No events yet. Replay the signals (60× or “jump to day 9”) to let the
        on-device detectors fire.
      </div>
    );
  }
  return (
    <div className="eventlog">
      {events.map(({ event, sent }) => (
        <div key={event.id} className={`event event--${event.severity}`}>
          <div className="event__top">
            <span className={`chip chip--kind`}>{event.kind}</span>
            <span
              className={`chip${
                event.severity === "attention" ? " chip--attention" : ""
              }`}
            >
              {event.severity}
            </span>
            <span className="chip">{event.condition}</span>
            <span className="event__time">{timeLabel(event.created_at)}</span>
          </div>
          <div className="event__summary">{event.summary}</div>
          <div className="event__foot">
            <span>{event.source}</span>
            <span>bytes_left_device: {event.redaction.bytes_left_device}</span>
            {event.entities.length > 0 && (
              <span>{event.entities.length} entities</span>
            )}
            <span className={sent ? "event__sent" : "event__held"}>
              {sent ? "↑ summary shared" : "held on-device"}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
