import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { QueueItemSchema, type QueueItem } from "@sentinel/shared-types";

// In-memory queue with JSON file persistence (no DB — PRD §3.1 queue-store.ts).
// Composite QueueItems are supported: one item's `request.input` may bundle
// several proposed actions (e.g. titration-hold + kit order + BP focus).

export class QueueStore {
  private items: QueueItem[] = [];

  constructor(private readonly path: string) {
    if (existsSync(this.path)) {
      const raw = JSON.parse(readFileSync(this.path, "utf8")) as unknown[];
      this.items = raw.map((i) => QueueItemSchema.parse(i));
    }
  }

  list(): QueueItem[] {
    return this.items;
  }

  get(id: string): QueueItem | undefined {
    return this.items.find((i) => i.id === id);
  }

  create(item: QueueItem): QueueItem {
    const parsed = QueueItemSchema.parse(item);
    this.items.push(parsed);
    this.persist();
    return parsed;
  }

  patch(id: string, patch: Partial<QueueItem>): QueueItem | undefined {
    const item = this.get(id);
    if (!item) return undefined;
    const patched = QueueItemSchema.parse({ ...item, ...patch });
    Object.assign(item, patched);
    this.persist();
    return item;
  }

  private persist(): void {
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, JSON.stringify(this.items, null, 2) + "\n");
  }
}

let seq = 0;
export const newRequestId = (prefix: string): string =>
  `${prefix}_${Date.now().toString(36)}${(seq++).toString(36)}`;
