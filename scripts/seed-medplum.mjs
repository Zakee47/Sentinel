#!/usr/bin/env node
// Seed Sarah's demo record into a Medplum project (PRD P0-9, Workstream A task 2).
//
// Reads fixtures/sarah.fhir.json and upserts every entry into Medplum via a FHIR
// transaction bundle, so the eMed MCP server can run in live mode (USE_FIXTURE=0).
//
// STATUS: documented, UNTESTED against a live Medplum sandbox — no Medplum
// credentials were available in the session that wrote it. Treat the calls below
// as the intended path per Medplum docs; verify against a real project before the
// demo. Fixture mode (the default) needs none of this.
//
// Usage:
//   MEDPLUM_CLIENT_ID=... MEDPLUM_CLIENT_SECRET=... \
//   [MEDPLUM_BASE_URL=https://api.medplum.com/] \
//   node scripts/seed-medplum.mjs
//
// Requires the sentinel-server workspace deps installed (`pnpm install`), which
// provide @medplum/core.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { MedplumClient } from "@medplum/core";

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURE_PATH = join(__dirname, "..", "fixtures", "sarah.fhir.json");

const clientId = process.env.MEDPLUM_CLIENT_ID;
const clientSecret = process.env.MEDPLUM_CLIENT_SECRET;
const baseUrl = process.env.MEDPLUM_BASE_URL ?? "https://api.medplum.com/";

if (!clientId || !clientSecret) {
  console.error(
    "Missing credentials. Set MEDPLUM_CLIENT_ID and MEDPLUM_CLIENT_SECRET.\n" +
      "(For the demo you can instead run everything in fixture mode with USE_FIXTURE=1.)",
  );
  process.exit(1);
}

/**
 * Convert the collection bundle in the fixture into a `transaction` bundle whose
 * entries upsert by resourceType + id (conditional update via If-None-Exist would
 * also work; here we PUT to a stable id so re-running the script is idempotent).
 */
function toTransactionBundle(collection) {
  const entries = (collection.entry ?? [])
    .map((e) => e.resource)
    .filter(Boolean)
    .map((resource) => ({
      resource,
      request:
        resource.id !== undefined
          ? { method: "PUT", url: `${resource.resourceType}/${resource.id}` }
          : { method: "POST", url: resource.resourceType },
    }));

  return { resourceType: "Bundle", type: "transaction", entry: entries };
}

async function main() {
  const collection = JSON.parse(readFileSync(FIXTURE_PATH, "utf8"));

  const medplum = new MedplumClient({ baseUrl });
  await medplum.startClientLogin(clientId, clientSecret);

  const tx = toTransactionBundle(collection);
  console.log(`Seeding ${tx.entry.length} resource(s) into ${baseUrl} ...`);

  const result = await medplum.executeBatch(tx);

  const outcomes = (result.entry ?? []).map((e, i) => {
    const src = tx.entry[i]?.resource;
    const status = e.response?.status ?? "?";
    return `  ${src?.resourceType}/${src?.id ?? "(new)"} -> ${status}`;
  });
  console.log("Done:\n" + outcomes.join("\n"));
}

main().catch((err) => {
  console.error("Seed failed:", err?.message ?? err);
  process.exit(1);
});
