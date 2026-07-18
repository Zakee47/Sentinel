#!/usr/bin/env python3
"""Localhost OpenMed fallback service (PRD §3.2 risk 1, docs/on-device-fallback.md).

If WebGPU/WASM misbehaves on the demo laptop, run the SAME OpenMed models via the
`openmed` Python package behind localhost FastAPI — still truthfully on-device,
still internet-silent. The browser pipeline stays primary.

    pip install openmed fastapi uvicorn
    python scripts/openmed-local-server.py          # http://127.0.0.1:8765

    POST /analyze {"text": "..."} →
      {"entities": [...], "redactedText": "...", "summary": "...",
       "redaction": {"pii_types_removed": [...], "bytes_left_device": 0}}

Response shape mirrors analyze() in apps/sentinel-web/src/openmed-pipeline.ts.
"""

import re
import uvicorn
from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="OpenMed local fallback", docs_url=None, redoc_url=None)

DISEASE_MODEL = "OpenMed/OpenMed-NER-DiseaseDetect-ElectraMed-33M-v1"
PHARMA_MODEL = "OpenMed/OpenMed-NER-PharmaDetect-ElectraMed-33M-v1"
PII_MODEL = "OpenMed/OpenMed-PII-LiteClinical-Small-66M-v1"

_pipelines = None


def get_pipelines():
    """Lazy-load OpenMed pipelines; fall back to rules-only when unavailable."""
    global _pipelines
    if _pipelines is None:
        try:
            import openmed  # type: ignore

            _pipelines = {
                "disease": openmed.load_pipeline(DISEASE_MODEL),
                "pharma": openmed.load_pipeline(PHARMA_MODEL),
                "pii": openmed.load_pipeline(PII_MODEL),
            }
        except Exception as exc:  # noqa: BLE001 — any load failure → rules mode
            print(f"[openmed-local] model load failed ({exc}); rules-only mode")
            _pipelines = {}
    return _pipelines


MONTHS = r"January|February|March|April|May|June|July|August|September|October|November|December"

PII_RULES = [
    ("EMAIL", re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")),
    ("PHONE", re.compile(r"(?:\+44\s?\d{4}|\(?0\d{4}\)?)\s?\d{3}\s?\d{3}\b|\b0\d{9,10}\b")),
    ("NHS_NUMBER", re.compile(r"\bNHS(?:\s*(?:number|no\.?))?\s*\d{3}\s?\d{3}\s?\d{4}\b", re.I)),
    (
        "ADDRESS",
        re.compile(
            r"\b\d+\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\s+"
            r"(?:Grove|Street|St|Road|Rd|Lane|Ln|Avenue|Ave|Close|Drive|Way|Court|Place|Gardens|Terrace)\b"
            r"(?:,\s*[A-Z][a-z]+)?"
        ),
    ),
    ("POSTCODE", re.compile(r"\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b")),
    (
        "DOB",
        re.compile(
            rf"\b\d{{1,2}}(?:st|nd|rd|th)?\s+(?:{MONTHS})\s+\d{{4}}\b|\b\d{{4}}-\d{{2}}-\d{{2}}\b",
            re.I,
        ),
    ),
    (
        "NAME",
        re.compile(r"(?<=\b)(?:it'?s|i'?m|this is|my name is|i am|from)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})"),
    ),
]

SYMPTOMS = re.compile(
    r"\bhead(?:'s)?\b[^.,;!?]{0,24}?\bthumpy\b|\bqueas(?:y|iness)\b|\bnause(?:a|ous|ated)\b"
    r"|\bheadaches?\b|\bthumpy\b|\bdizz(?:y|iness)\b|\bvomit(?:ing|ed)?\b",
    re.I,
)
DRUGS = re.compile(r"\bmounjaro\b|\btirzepatide\b|\bmetformin\b|\bramipril\b|\bpens?\b|\bjabs?\b|\binjections?\b", re.I)
DISEASES = re.compile(r"\bdiabetes\b|\bhypertension\b|\bobesity\b", re.I)


class AnalyzeIn(BaseModel):
    text: str


def rule_pii(text):
    spans = []
    for pii_type, rx in PII_RULES:
        for m in rx.finditer(text):
            grp = 1 if pii_type == "NAME" and m.groups() else 0
            spans.append({"start": m.start(grp), "end": m.end(grp), "type": pii_type})
    spans.sort(key=lambda s: (s["start"], -s["end"]))
    merged = []
    for s in spans:
        if merged and s["start"] < merged[-1]["end"]:
            merged[-1]["end"] = max(merged[-1]["end"], s["end"])
        else:
            merged.append(dict(s))
    return merged


@app.post("/analyze")
def analyze(body: AnalyzeIn):
    text = body.text
    pipes = get_pipelines()

    pii = rule_pii(text)
    if "pii" in pipes:
        try:
            for ent in pipes["pii"](text):
                pii.append({"start": ent["start"], "end": ent["end"], "type": ent["entity_group"].upper()})
        except Exception as exc:  # noqa: BLE001
            print(f"[openmed-local] PII inference failed: {exc}")
        pii = rule_pii(text) if not pii else sorted(pii, key=lambda s: s["start"])

    out, cursor = [], 0
    for s in pii:
        if s["start"] < cursor:
            continue
        out.append(text[cursor : s["start"]])
        out.append(f"[REDACTED:{s['type']}]")
        cursor = s["end"]
    out.append(text[cursor:])
    redacted = "".join(out)

    entities = []
    for label, rx in (("SYMPTOM", SYMPTOMS), ("DRUG", DRUGS), ("DISEASE", DISEASES)):
        for m in rx.finditer(redacted):
            entities.append({"text": m.group(0), "label": label, "score": 1.0, "span": [m.start(), m.end()]})
    for key, label in (("disease", "DISEASE"), ("pharma", "DRUG")):
        if key in pipes:
            try:
                for ent in pipes[key](redacted):
                    if "[REDACTED:" in ent["word"]:
                        continue
                    entities.append(
                        {
                            "text": ent["word"],
                            "label": label,
                            "score": float(ent["score"]),
                            "span": [ent["start"], ent["end"]],
                        }
                    )
            except Exception as exc:  # noqa: BLE001
                print(f"[openmed-local] {key} inference failed: {exc}")
    entities.sort(key=lambda e: e["span"][0])

    pii_types = sorted({s["type"] for s in pii})
    symptoms = sorted({e["text"].lower() for e in entities if e["label"] == "SYMPTOM"})
    drugs = sorted({e["text"].lower() for e in entities if e["label"] == "DRUG"})
    parts = []
    if symptoms:
        parts.append(f"symptoms: {', '.join(symptoms)}")
    if drugs:
        parts.append(f"medication mentions: {', '.join(drugs)}")
    summary = f"Patient note — {'; '.join(parts) or 'no clinical entities detected'}."
    summary += f" PII removed: {', '.join(pii_types)}." if pii_types else " No PII detected."

    return {
        "entities": entities,
        "redactedText": redacted,
        "summary": summary[:280],
        "redaction": {"pii_types_removed": pii_types, "bytes_left_device": 0},
    }


@app.get("/health")
def health():
    return {"ok": True, "models_loaded": bool(get_pipelines())}


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8765)
