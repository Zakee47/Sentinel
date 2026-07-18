#!/usr/bin/env node
// Prefetch OpenMed ONNX weights into apps/sentinel-web/public/models/ so the
// pipeline loads with zero network (openmed-pipeline.ts auto-detects them and
// sets allowRemoteModels=false; sw.js then keeps them cached offline).
//
// Usage: node scripts/download-models.mjs   (or: pnpm models:download)
// ~260 MB total; files are skipped when already present and size-matched.

import { createWriteStream, existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DEST = join(ROOT, "apps", "sentinel-web", "public", "models");

// Keep in sync with OPENMED_MODELS in apps/sentinel-web/src/openmed-pipeline.ts.
const MODELS = [
  "OpenMed/OpenMed-NER-DiseaseDetect-ElectraMed-33M-v1-onnx-android",
  "OpenMed/OpenMed-NER-PharmaDetect-ElectraMed-33M-v1-onnx-android",
  "OpenMed/OpenMed-PII-LiteClinical-Small-66M-v1-onnx-android",
];

// The pipeline loads dtype:"int8" with subfolder:"" → model_int8.onnx at repo root.
const FILES = ["config.json", "tokenizer.json", "tokenizer_config.json", "model_int8.onnx"];

async function remoteSize(url) {
  const res = await fetch(url, { method: "HEAD", redirect: "follow" });
  return res.ok ? Number(res.headers.get("content-length") ?? -1) : -1;
}

async function download(url, dest) {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok || !res.body) throw new Error(`GET ${url} → ${res.status}`);
  mkdirSync(dirname(dest), { recursive: true });
  await pipeline(Readable.fromWeb(res.body), createWriteStream(dest));
}

let failures = 0;
for (const model of MODELS) {
  for (const file of FILES) {
    const url = `https://huggingface.co/${model}/resolve/main/${file}`;
    const dest = join(DEST, model, file);
    try {
      if (existsSync(dest)) {
        const want = await remoteSize(url);
        if (want === -1 || statSync(dest).size === want) {
          console.log(`✓ ${model}/${file} (cached)`);
          continue;
        }
      }
      process.stdout.write(`↓ ${model}/${file} … `);
      await download(url, dest);
      console.log(`done (${(statSync(dest).size / 1048576).toFixed(1)} MB)`);
    } catch (err) {
      failures++;
      console.error(`✗ ${model}/${file}: ${err.message}`);
    }
  }
}

if (failures > 0) {
  console.error(`\n${failures} file(s) failed — pipeline will fall back to the Hub (online) or rules engine.`);
  process.exitCode = 1;
} else {
  console.log(`\nAll model weights in ${DEST} — demo is now offline-capable.`);
}
