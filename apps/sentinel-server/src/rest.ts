import type { Express } from "express";
import { SentinelEventSchema, type SentinelEvent } from "@sentinel/shared-types";
import { currentCard, getCardState, setCardState } from "./lib/card-state.js";
import type { QueueStore } from "./lib/queue-store.js";

// Session-0 REST contracts, kept intact on the Skybridge express app:
// /api/events, /api/queue, /api/card/:patientId, /api/whatsapp/webhook.

export function registerRestRoutes(
  app: Express,
  queue: QueueStore,
  events: SentinelEvent[]
): void {
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.post("/api/events", (req, res) => {
    const parsed = SentinelEventSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    events.push(parsed.data);
    if (parsed.data.severity !== "info") setCardState("attention");
    res.status(201).json({ received: parsed.data.id });
  });
  app.get("/api/events", (_req, res) => {
    res.json(events);
  });

  app.get("/api/queue", (_req, res) => {
    res.json(queue.list());
  });
  app.patch("/api/queue/:id", (req, res) => {
    const existing = queue.get(req.params.id);
    if (!existing) {
      res.status(404).json({ error: "not found" });
      return;
    }
    let item;
    try {
      item = queue.patch(req.params.id, req.body);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
      return;
    }
    if (item && (item.status === "approved" || item.status === "adjusted")) {
      setCardState("resolved");
    }
    res.json(item);
  });

  app.get("/api/card/:patientId", (_req, res) => {
    res.json(currentCard());
  });
  app.post("/api/card/state", (req, res) => {
    const state = setCardState(String((req.body as { state?: string })?.state ?? ""));
    if (!state) {
      res.status(400).json({ error: "unknown state" });
      return;
    }
    res.json({ state: getCardState() });
  });

  app.post("/api/whatsapp/webhook", (_req, res) => {
    res.sendStatus(200);
  });
  app.get("/api/whatsapp/webhook", (req, res) => {
    // Meta verification handshake — Workstream D wires the real verify token check
    res.send(String(req.query["hub.challenge"] ?? ""));
  });
}
