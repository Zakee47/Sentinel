// Clinician review surface (Workstream B2). Serves the static /clinic app and
// seeds the composite Act-3 demo QueueItem so the queue is reviewable standalone.
import express, { type Express } from "express";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { QueueItemSchema, type QueueItem } from "@sentinel/shared-types";

type QueueLike = {
  list(): QueueItem[];
  create(item: QueueItem): QueueItem;
};

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLINIC_DIR = join(__dirname, "..", "clinic");
const REPO_ROOT = join(__dirname, "..", "..", "..", "..");

export function mountClinic(app: Express, queue: QueueLike): void {
  const fixture = QueueItemSchema.parse(
    JSON.parse(
      readFileSync(join(REPO_ROOT, "fixtures", "queue", "composite-act3.json"), "utf8")
    )
  );
  if (!queue.list().some((q) => q.id === fixture.id)) queue.create(fixture);

  app.get("/clinic/tokens.css", (_req, res) =>
    res
      .type("text/css")
      .send(readFileSync(join(REPO_ROOT, "packages", "card-ui", "tokens.css"), "utf8"))
  );
  app.use("/clinic", express.static(CLINIC_DIR));
  app.get("/clinic/:id", (_req, res) => res.sendFile(join(CLINIC_DIR, "index.html")));
}
