import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

// Privacy rule 4 (PRD §3.3): every MCP tool call is appended to audit.log.json
// with timestamp, tool, caller, input hash.

export interface AuditEntry {
  timestamp: string;
  tool: string;
  caller: string;
  input_hash: string;
}

export const hashInput = (input: unknown): string =>
  createHash("sha256").update(JSON.stringify(input ?? null)).digest("hex");

export class AuditLog {
  constructor(private readonly path: string) {}

  read(): AuditEntry[] {
    if (!existsSync(this.path)) return [];
    return JSON.parse(readFileSync(this.path, "utf8")) as AuditEntry[];
  }

  append(tool: string, caller: string, input: unknown): AuditEntry {
    const entry: AuditEntry = {
      timestamp: new Date().toISOString(),
      tool,
      caller,
      input_hash: hashInput(input),
    };
    const entries = this.read();
    entries.push(entry);
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, JSON.stringify(entries, null, 2) + "\n");
    return entry;
  }
}
