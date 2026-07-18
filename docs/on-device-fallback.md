# On-device pipeline: paths & fallbacks (PRD §3.2, risk 1)

The P0-5 pipeline has three execution paths, tried in this order. All three are
truthfully "on-device": raw text never crosses the internet.

## 1. Primary — browser, Transformers.js ONNX (WebGPU → WASM)

`apps/sentinel-web/src/openmed-pipeline.ts` loads three OpenMed models via
Transformers.js. WebGPU is used when `navigator.gpu` yields an adapter;
otherwise it falls back to WASM automatically.

| Role | Model | int8 size |
|------|-------|-----------|
| Disease NER | `OpenMed/OpenMed-NER-DiseaseDetect-ElectraMed-33M-v1-onnx-android` | ~66 MB |
| Drug/chem NER | `OpenMed/OpenMed-NER-PharmaDetect-ElectraMed-33M-v1-onnx-android` | ~66 MB |
| PII / PHI | `OpenMed/OpenMed-PII-LiteClinical-Small-66M-v1-onnx-android` | ~131 MB |

**Substitution note:** the PRD names "DiseaseDetect / PharmaDetect (small) + OpenMed
PII English (~40 MB)". OpenMed only publishes ONNX exports in its `*-onnx-android`
repos; the smallest English variants with ONNX exports are the ElectraMed-33M NER
pair and PII LiteClinical-Small-66M (no ~40 MB English PII ONNX export exists), so
those are used.

### Offline prefetch (P1-6)

```bash
node scripts/download-models.mjs   # → apps/sentinel-web/public/models/** (~260 MB)
```

The pipeline probes `/models/.../config.json`; when present it sets
`allowRemoteModels=false` and loads everything locally. `public/sw.js`
(registered by the panel) caches `/models/**` cache-first, so after one load the
panel works with the network fully disabled. `public/manifest.webmanifest`
makes the surface installable as a PWA.

## 2. Always-on rules layer (zero download, default in tests/CI)

A deterministic clinical lexicon + PII regex engine inside `openmed-pipeline.ts`
runs on EVERY call — under the models as a redaction safety net, and alone when
no models are loaded (`analyze(text)` before `preloadModels()`, `USE_FIXTURE`
mode, vitest). This is what keeps the demo alive with zero keys and zero
downloads, and what the PRD §3.3 rule-2 unit tests pin down.

Privacy ordering invariant (both engines): PII is detected and redacted FIRST;
clinical NER runs on the redacted text only, so entity payloads cannot contain PII.

## 3. Fallback — localhost Python `openmed` FastAPI

If WebGPU/WASM misbehaves on the demo laptop:

```bash
pip install openmed fastapi uvicorn
python scripts/openmed-local-server.py    # http://127.0.0.1:8765
curl -s localhost:8765/analyze -H 'content-type: application/json' \
     -d '{"text":"been queasy since the new pen"}'
```

`POST /analyze {text}` returns the same `{entities, redactedText, summary, redaction}`
shape as the browser `analyze()`, so the panel can be pointed at it with a one-line
fetch swap. Localhost only — still network-tab-silent to the internet. If the
`openmed` package itself fails to load, the server degrades to the same rules
engine as path 2.

Test both paths Friday night (risk register item 1).
