// Session 0 stub REST server. Workstream A replaces this with the Skybridge app
// (MCP tools + views) while keeping these REST routes and their contracts intact.
import express from "express";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  SentinelEventSchema,
  QueueItemSchema,
  CardSpecSchema,
  type QueueItem,
  type SentinelEvent,
  type CardSpec,
} from "@sentinel/shared-types";
import { mountClinic } from "./routes/clinic.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(__dirname, "..", "..", "..", "fixtures");
const loadJson = (rel: string) =>
  JSON.parse(readFileSync(join(FIXTURES, rel), "utf8")) as unknown;

const cards: Record<string, CardSpec> = {
  steady: CardSpecSchema.parse(loadJson("cards/steady.json")),
  attention: CardSpecSchema.parse(loadJson("cards/attention.json")),
  "attention-in-claude": CardSpecSchema.parse(loadJson("cards/attention-in-claude.json")),
  resolved: CardSpecSchema.parse(loadJson("cards/resolved.json")),
};

const events: SentinelEvent[] = [];
const queue: QueueItem[] = [];
let cardState: keyof typeof cards = "steady";

const app = express();
app.use(express.json({ limit: "2mb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true }));

mountClinic(app, queue);

app.post("/api/events", (req, res) => {
  const parsed = SentinelEventSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  events.push(parsed.data);
  if (parsed.data.severity !== "info") cardState = "attention";
  return res.status(201).json({ received: parsed.data.id });
});
app.get("/api/events", (_req, res) => res.json(events));

app.get("/api/queue", (_req, res) => res.json(queue));
app.patch("/api/queue/:id", (req, res) => {
  const item = queue.find((q) => q.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  const patched = QueueItemSchema.safeParse({ ...item, ...req.body });
  if (!patched.success) return res.status(400).json({ error: patched.error.flatten() });
  Object.assign(item, patched.data);
  if (item.status === "approved" || item.status === "adjusted") cardState = "resolved";
  return res.json(item);
});

app.get("/api/card/:patientId", (_req, res) => res.json(cards[cardState]));
app.post("/api/card/state", (req, res) => {
  const state = String(req.body?.state ?? "");
  if (!(state in cards)) return res.status(400).json({ error: "unknown state" });
  cardState = state as keyof typeof cards;
  return res.json({ state: cardState });
});

app.post("/api/whatsapp/webhook", (_req, res) => res.sendStatus(200));
app.get("/api/whatsapp/webhook", (req, res) => {
  // Meta verification handshake — Workstream D wires the real verify token check
  res.send(String(req.query["hub.challenge"] ?? ""));
});

const port = Number(process.env.SERVER_PORT ?? 3001);
app.listen(port, () => console.log(`[sentinel-server] listening on :${port}`));
