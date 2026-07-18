// On-device OpenMed NER + PHI redaction pipeline (PRD P0-5, §3.3, §4-C task 3).
//
// Order of operations (privacy invariant, PRD §3.3 rule 2):
//   raw text → PHI detection (OpenMed PII model + deterministic regex safety net)
//            → redactedText with [REDACTED:TYPE] placeholders
//            → clinical NER (Disease + Pharma models + clinical lexicon) on the
//              REDACTED text only — entity payloads can therefore never contain PII.
//
// Models (Transformers.js, ONNX, WebGPU with WASM fallback — see docs/on-device-fallback.md):
//   OpenMed/OpenMed-NER-DiseaseDetect-ElectraMed-33M-v1-onnx-android
//   OpenMed/OpenMed-NER-PharmaDetect-ElectraMed-33M-v1-onnx-android
//   OpenMed/OpenMed-PII-LiteClinical-Small-66M-v1-onnx-android
// Substitution note: the PRD names "OpenMed DiseaseDetect / PharmaDetect (small) +
// OpenMed PII English (~40MB)". The OpenMed org only publishes ONNX exports under the
// "*-onnx-android" repos; the smallest English variants with ONNX exports are the
// ElectraMed-33M NER pair and the PII LiteClinical-Small-66M — those are used here.
// The rules layer below always runs (defence in depth) and doubles as the zero-network
// fixture fallback, so `analyze` works with no models loaded (USE_FIXTURE / tests).

import type { Entity } from "@sentinel/shared-types";

export const OPENMED_MODELS = {
  disease: "OpenMed/OpenMed-NER-DiseaseDetect-ElectraMed-33M-v1-onnx-android",
  pharma: "OpenMed/OpenMed-NER-PharmaDetect-ElectraMed-33M-v1-onnx-android",
  pii: "OpenMed/OpenMed-PII-LiteClinical-Small-66M-v1-onnx-android",
} as const;

export type EntityLabel = Entity["label"];

export interface PiiSpan {
  start: number;
  end: number;
  type: string; // e.g. "NAME", "PHONE", "EMAIL" — becomes [REDACTED:TYPE]
  text: string;
}

export interface AnalyzeResult {
  /** Clinical entities; spans index into `redactedText`. */
  entities: Entity[];
  /** Input with every PHI span replaced by [REDACTED:TYPE]. */
  redactedText: string;
  /** De-identified one-line summary (≤ 280 chars), built only from entity texts. */
  summary: string;
  /** SentinelEvent.redaction proof field (PRD §5.1). */
  redaction: { pii_types_removed: string[]; bytes_left_device: 0 };
  /** PII spans found in the ORIGINAL text (never serialise these — UI strike-through only). */
  piiSpans: PiiSpan[];
  /** Which engine produced the clinical entities. */
  engine: "onnx" | "rules";
}

export type PipelineDevice = "webgpu" | "wasm";
export type PipelineStatus =
  | { state: "idle" }
  | { state: "loading"; progress: number; file?: string }
  | { state: "ready"; device: PipelineDevice }
  | { state: "error"; message: string };

// ---------------------------------------------------------------------------
// Deterministic rules layer — always applied; sole engine in fixture mode.
// ---------------------------------------------------------------------------

const SYMPTOM_PATTERNS: { re: RegExp; canonical?: string }[] = [
  { re: /\bhead(?:'s)?\b[^.,;!?]{0,24}?\bthumpy\b/gi, canonical: "head thumpy" },
  { re: /\bqueas(?:y|iness)\b/gi },
  { re: /\bnause(?:a|ous|ated)\b/gi },
  { re: /\bheadaches?\b/gi },
  { re: /\bthumpy\b/gi },
  { re: /\bdizz(?:y|iness)\b/gi },
  { re: /\bvomit(?:ing|ed)?\b/gi },
  { re: /\bbloat(?:ed|ing)\b/gi },
  { re: /\bconstipat(?:ed|ion)\b/gi },
  { re: /\bdiarrh?oea\b/gi },
  { re: /\bfatigue[d]?\b/gi },
  { re: /\bheartburn\b/gi },
  { re: /\breflux\b/gi },
  { re: /\bcramp(?:s|ing)?\b/gi },
  { re: /\b(?:feeling|felt|been)\s+sick\b/gi },
  { re: /\bappetite\s+loss\b|\bloss\s+of\s+appetite\b/gi },
];

// pen / jab / injection are DRUG-ADMIN colloquialisms → DRUG per the contract label set.
const DRUG_PATTERNS: RegExp[] = [
  /\bmounjaro\b/gi,
  /\btirzepatide\b/gi,
  /\bmetformin\b/gi,
  /\bramipril\b/gi,
  /\binsulin\b/gi,
  /\bpens?\b/gi,
  /\bjabs?\b/gi,
  /\binjections?\b/gi,
];

const DISEASE_PATTERNS: RegExp[] = [
  /\btype\s*2\s*diabetes\b|\bdiabetes\b/gi,
  /\bhypertension\b/gi,
  /\bobesity\b/gi,
  /\bmetabolic\s+syndrome\b/gi,
];

const MEASUREMENT_PATTERNS: RegExp[] = [
  /\b\d{2,3}\s*\/\s*\d{2,3}\b/g, // BP e.g. 150/95
  /\b\d+(?:\.\d+)?\s?(?:kg|mmol\/?l|mg|bpm|%)\b/gi,
];

const RULE_NER: { label: EntityLabel; patterns: { re: RegExp; canonical?: string }[] }[] = [
  { label: "SYMPTOM", patterns: SYMPTOM_PATTERNS },
  { label: "DRUG", patterns: DRUG_PATTERNS.map((re) => ({ re })) },
  { label: "DISEASE", patterns: DISEASE_PATTERNS.map((re) => ({ re })) },
  { label: "MEASUREMENT", patterns: MEASUREMENT_PATTERNS.map((re) => ({ re })) },
];

const MONTHS =
  "January|February|March|April|May|June|July|August|September|October|November|December";

const PII_RULES: { type: string; re: RegExp }[] = [
  { type: "EMAIL", re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  { type: "PHONE", re: /(?:\+44\s?\d{4}|\(?0\d{4}\)?)\s?\d{3}\s?\d{3}\b|\b0\d{9,10}\b/g },
  { type: "NHS_NUMBER", re: /\bNHS(?:\s*(?:number|no\.?))?\s*\d{3}\s?\d{3}\s?\d{4}\b/gi },
  {
    type: "ADDRESS",
    re: new RegExp(
      String.raw`\b\d+\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\s+(?:Grove|Street|St|Road|Rd|Lane|Ln|Avenue|Ave|Close|Drive|Way|Court|Place|Gardens|Terrace)\b(?:,\s*[A-Z][a-z]+)?`,
      "g",
    ),
  },
  { type: "POSTCODE", re: /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/g },
  {
    type: "DOB",
    re: new RegExp(
      String.raw`\b\d{1,2}(?:st|nd|rd|th)?\s+(?:${MONTHS})\s+\d{4}\b|\b(?:${MONTHS})\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\b`,
      "gi",
    ),
  },
  {
    type: "NAME",
    // Names introduced by a conversational cue, e.g. "it's Sarah Mitchell".
    re: /(?<=\b(?:it'?s|i'?m|this is|my name(?:'s| is)|i am|from)\s+)[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}/g,
  },
];

// Tokens of names already redacted this session — standalone later mentions
// ("Sarah") are struck even without a conversational cue.
const knownNameTokens = new Set<string>();

function ruleFindPii(text: string): PiiSpan[] {
  const spans: PiiSpan[] = [];
  for (const { type, re } of PII_RULES) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      spans.push({ start: m.index, end: m.index + m[0].length, type, text: m[0] });
      if (type === "NAME") {
        for (const tok of m[0].split(/\s+/)) knownNameTokens.add(tok.toLowerCase());
      }
    }
  }
  if (knownNameTokens.size > 0) {
    for (const m of text.matchAll(/\b[A-Z][a-z]+\b/g)) {
      if (knownNameTokens.has(m[0].toLowerCase())) {
        spans.push({ start: m.index, end: m.index + m[0].length, type: "NAME", text: m[0] });
      }
    }
  }
  return spans;
}

function ruleFindEntities(text: string): Entity[] {
  const entities: Entity[] = [];
  for (const { label, patterns } of RULE_NER) {
    for (const { re } of patterns) {
      re.lastIndex = 0;
      for (const m of text.matchAll(re)) {
        entities.push({
          text: m[0],
          label,
          score: 1,
          span: [m.index, m.index + m[0].length],
        });
      }
    }
  }
  return entities;
}

/** Longest-match-wins de-overlap; stable by start position. */
function dedupeSpans<T extends { span: [number, number]; score: number }>(items: T[]): T[] {
  const sorted = [...items].sort(
    (a, b) => b.span[1] - b.span[0] - (a.span[1] - a.span[0]) || b.score - a.score,
  );
  const kept: T[] = [];
  for (const item of sorted) {
    const overlaps = kept.some((k) => item.span[0] < k.span[1] && k.span[0] < item.span[1]);
    if (!overlaps) kept.push(item);
  }
  return kept.sort((a, b) => a.span[0] - b.span[0]);
}

function mergePiiSpans(spans: PiiSpan[]): PiiSpan[] {
  const sorted = [...spans].sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: PiiSpan[] = [];
  for (const s of sorted) {
    const last = merged[merged.length - 1];
    if (last && s.start < last.end) {
      if (s.end > last.end) last.end = s.end;
    } else {
      merged.push({ ...s });
    }
  }
  return merged;
}

function redact(text: string, spans: PiiSpan[]): string {
  let out = "";
  let cursor = 0;
  for (const s of spans) {
    out += text.slice(cursor, s.start) + `[REDACTED:${s.type}]`;
    cursor = s.end;
  }
  return out + text.slice(cursor);
}

function buildSummary(entities: Entity[], piiTypes: string[]): string {
  const by = (label: EntityLabel) =>
    [...new Set(entities.filter((e) => e.label === label).map((e) => e.text.toLowerCase()))];
  const parts: string[] = [];
  const symptoms = by("SYMPTOM");
  const drugs = by("DRUG");
  const diseases = by("DISEASE");
  if (symptoms.length) parts.push(`symptoms: ${symptoms.join(", ")}`);
  if (drugs.length) parts.push(`medication mentions: ${drugs.join(", ")}`);
  if (diseases.length) parts.push(`conditions: ${diseases.join(", ")}`);
  if (parts.length === 0) parts.push("no clinical entities detected");
  const pii = piiTypes.length ? ` PII removed: ${piiTypes.join(", ")}.` : " No PII detected.";
  return `Patient note — ${parts.join("; ")}.${pii}`.slice(0, 280);
}

// ---------------------------------------------------------------------------
// ONNX model layer (Transformers.js) — loaded on demand in the browser.
// ---------------------------------------------------------------------------

type TokenClassifier = (text: string) => Promise<{ entity: string; score: number; word: string }[]>;

interface LoadedModels {
  disease: TokenClassifier;
  pharma: TokenClassifier;
  pii: TokenClassifier;
  device: PipelineDevice;
}

let loaded: LoadedModels | null = null;
let status: PipelineStatus = { state: "idle" };
const statusListeners = new Set<(s: PipelineStatus) => void>();

export function getPipelineStatus(): PipelineStatus {
  return status;
}
export function onPipelineStatus(fn: (s: PipelineStatus) => void): () => void {
  statusListeners.add(fn);
  fn(status);
  return () => statusListeners.delete(fn);
}
function setStatus(s: PipelineStatus) {
  status = s;
  for (const fn of statusListeners) fn(s);
}

async function supportsWebGpu(): Promise<boolean> {
  const nav = globalThis.navigator as (Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }) | undefined;
  if (!nav?.gpu) return false;
  try {
    return (await nav.gpu.requestAdapter()) != null;
  } catch {
    return false;
  }
}

/**
 * Load the three OpenMed models. WebGPU preferred, WASM fallback (PRD §3.2).
 * Weights are served from /models/** when prefetched by scripts/download-models.mjs
 * (and cached by the service worker for offline use); otherwise fetched from the HF Hub.
 */
export async function preloadModels(): Promise<void> {
  if (loaded) return;
  setStatus({ state: "loading", progress: 0 });
  try {
    const { pipeline, env } = await import("@huggingface/transformers");

    // Prefer locally prefetched weights (offline demo path).
    env.localModelPath = "/models/";
    env.allowLocalModels = true;
    const local = await fetch(`/models/${OPENMED_MODELS.disease}/config.json`, { method: "HEAD" })
      .then((r) => r.ok)
      .catch(() => false);
    env.allowRemoteModels = !local;

    const device: PipelineDevice = (await supportsWebGpu()) ? "webgpu" : "wasm";
    const files: Record<string, number> = {};
    const options = {
      subfolder: "",
      dtype: "int8",
      device,
      progress_callback: (p: { status?: string; file?: string; progress?: number }) => {
        if (p.status === "progress" && p.file != null) {
          files[p.file] = p.progress ?? 0;
          const vals = Object.values(files);
          const progress = vals.reduce((a, b) => a + b, 0) / (vals.length * 100);
          setStatus({ state: "loading", progress, file: p.file });
        }
      },
    } as Record<string, unknown>;

    const [disease, pharma, pii] = await Promise.all([
      pipeline("token-classification", OPENMED_MODELS.disease, options),
      pipeline("token-classification", OPENMED_MODELS.pharma, options),
      pipeline("token-classification", OPENMED_MODELS.pii, options),
    ]);
    const wrap = (p: unknown): TokenClassifier => {
      const fn = p as (t: string, o: Record<string, unknown>) => Promise<unknown>;
      return async (text: string) =>
        (await fn(text, { ignore_labels: ["O"] })) as { entity: string; score: number; word: string }[];
    };
    loaded = { disease: wrap(disease), pharma: wrap(pharma), pii: wrap(pii), device };
    setStatus({ state: "ready", device });
  } catch (err) {
    setStatus({ state: "error", message: err instanceof Error ? err.message : String(err) });
    throw err;
  }
}

interface Grouped {
  text: string;
  tag: string;
  score: number;
  span: [number, number];
}

/** Group B-/I- token outputs and locate their char spans in the source text. */
function groupTokens(
  tokens: { entity: string; score: number; word: string }[],
  source: string,
): Grouped[] {
  const groups: { tag: string; words: string[]; scores: number[] }[] = [];
  for (const t of tokens) {
    const clean = t.word.replace(/^##/, "").replace(/^[\u0120\u2581]/, "");
    const isCont = t.word.startsWith("##");
    const tag = t.entity.replace(/^[BI]-/, "");
    const last = groups[groups.length - 1];
    if (last && last.tag === tag && (t.entity.startsWith("I-") || isCont)) {
      if (isCont) last.words[last.words.length - 1] += clean;
      else last.words.push(clean);
      last.scores.push(t.score);
    } else {
      groups.push({ tag, words: [clean], scores: [t.score] });
    }
  }
  const out: Grouped[] = [];
  let cursor = 0;
  const lower = source.toLowerCase();
  for (const g of groups) {
    // Locate allowing arbitrary whitespace between words.
    let start = -1;
    let end = -1;
    const first = (g.words[0] ?? "").toLowerCase();
    if (first === "") continue;
    let at = lower.indexOf(first, cursor);
    while (at !== -1) {
      let pos = at + first.length;
      let ok = true;
      for (let i = 1; i < g.words.length; i++) {
        while (pos < source.length && /\s/.test(source.charAt(pos))) pos++;
        const w = (g.words[i] ?? "").toLowerCase();
        if (lower.startsWith(w, pos)) pos += w.length;
        else {
          ok = false;
          break;
        }
      }
      if (ok) {
        start = at;
        end = pos;
        break;
      }
      at = lower.indexOf(first, at + 1);
    }
    if (start === -1) continue;
    cursor = end;
    out.push({
      text: source.slice(start, end),
      tag: g.tag,
      score: g.scores.reduce((a, b) => a + b, 0) / g.scores.length,
      span: [start, end],
    });
  }
  return out;
}

const PII_MODEL_TYPE_MAP: Record<string, string> = {
  first_name: "NAME",
  last_name: "NAME",
  phone_number: "PHONE",
  fax_number: "PHONE",
  email: "EMAIL",
  date_of_birth: "DOB",
  street_address: "ADDRESS",
  city: "CITY",
  county: "COUNTY",
  state: "STATE",
  country: "COUNTRY",
  postcode: "POSTCODE",
  medical_record_number: "MRN",
  health_plan_beneficiary_number: "HEALTH_PLAN_ID",
  ssn: "SSN",
  nhs: "NHS_NUMBER",
  unique_id: "ID",
  customer_id: "ID",
  employee_id: "ID",
  account_number: "ACCOUNT",
  credit_debit_card: "CARD",
  url: "URL",
  user_name: "USERNAME",
  ipv4: "IP",
  ipv6: "IP",
  age: "AGE",
  date: "DATE",
  date_time: "DATE",
  time: "TIME",
};

const NER_MODEL_LABEL_MAP: Record<string, EntityLabel> = {
  DISEASE: "DISEASE",
  CHEM: "DRUG", // PharmaDetect emits B/I-CHEM
  DRUG: "DRUG",
  SYMPTOM: "SYMPTOM",
  ANATOMY: "ANATOMY",
  MEASUREMENT: "MEASUREMENT",
};

const MIN_MODEL_SCORE = 0.5;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface AnalyzeOptions {
  /** Force the deterministic rules engine even if models are loaded. */
  rulesOnly?: boolean;
}

/**
 * analyze(text) → { entities, redactedText, summary } (+ proof fields).
 * PHI is stripped BEFORE clinical NER; entity spans index into redactedText.
 */
export async function analyze(text: string, opts: AnalyzeOptions = {}): Promise<AnalyzeResult> {
  const useModels = !opts.rulesOnly && loaded != null;

  // 1. PII detection on the raw text (model union regex safety net).
  let piiSpans = ruleFindPii(text);
  if (useModels && loaded) {
    const piiTokens = await loaded.pii(text);
    for (const g of groupTokens(piiTokens, text)) {
      if (g.score < MIN_MODEL_SCORE) continue;
      const type = PII_MODEL_TYPE_MAP[g.tag.toLowerCase()] ?? g.tag.toUpperCase();
      piiSpans.push({ start: g.span[0], end: g.span[1], type, text: g.text });
      if (type === "NAME") {
        for (const tok of g.text.split(/\s+/)) knownNameTokens.add(tok.toLowerCase());
      }
    }
    // Re-run the name sweep now that the model may have taught us new names.
    piiSpans = piiSpans.concat(ruleFindPii(text));
  }
  const merged = mergePiiSpans(piiSpans);
  const redactedText = redact(text, merged);
  const piiTypesRemoved = [...new Set(merged.map((s) => s.type))].sort();

  // 2. Clinical NER on the REDACTED text only.
  let entities = ruleFindEntities(redactedText);
  let engine: AnalyzeResult["engine"] = "rules";
  if (useModels && loaded) {
    engine = "onnx";
    const [diseaseTokens, pharmaTokens] = await Promise.all([
      loaded.disease(redactedText),
      loaded.pharma(redactedText),
    ]);
    for (const g of [...groupTokens(diseaseTokens, redactedText), ...groupTokens(pharmaTokens, redactedText)]) {
      const label = NER_MODEL_LABEL_MAP[g.tag.toUpperCase()];
      if (!label || g.score < MIN_MODEL_SCORE) continue;
      if (/\[REDACTED:/.test(g.text)) continue;
      entities.push({ text: g.text, label, score: g.score, span: g.span });
    }
  }
  entities = dedupeSpans(entities);

  return {
    entities,
    redactedText,
    summary: buildSummary(entities, piiTypesRemoved),
    redaction: { pii_types_removed: piiTypesRemoved, bytes_left_device: 0 },
    piiSpans: merged,
    engine,
  };
}

/** Reset session name memory (tests). */
export function resetPipelineSession(): void {
  knownNameTokens.clear();
}
