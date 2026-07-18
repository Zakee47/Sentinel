// Workstream C1 — loads the real detectors (src/detectors/**, parallel session)
// as a BLACK BOX, falling back to the placeholder set if that module doesn't
// exist yet. The import path is held in a variable so tsc does not statically
// resolve it (the folder is owned by another workstream and may be absent).

import type { Detector, DetectorModule } from "./signals.js";
import { placeholderDetectors } from "./placeholder-detectors.js";

function isDetectorModule(mod: unknown): mod is DetectorModule {
  return (
    typeof mod === "object" &&
    mod !== null &&
    Array.isArray((mod as { detectors?: unknown }).detectors) &&
    (mod as { detectors: unknown[] }).detectors.every(
      (d) => typeof d === "function",
    )
  );
}

export interface LoadedDetectors {
  detectors: Detector[];
  source: "real" | "placeholder";
}

export async function loadDetectors(): Promise<LoadedDetectors> {
  const modulePath = "./detectors/index.js";
  try {
    const mod: unknown = await import(/* @vite-ignore */ modulePath);
    if (isDetectorModule(mod) && mod.detectors.length > 0) {
      return { detectors: mod.detectors, source: "real" };
    }
  } catch {
    // module not present yet — expected until the detectors workstream merges
  }
  return { detectors: placeholderDetectors, source: "placeholder" };
}
