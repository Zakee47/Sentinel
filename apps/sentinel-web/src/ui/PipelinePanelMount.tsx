// Mount point for the on-device OpenMed pipeline panel (demo beat 3), which is
// built by a parallel session in src/pipeline-panel/**. We load it as a BLACK
// BOX and render a placeholder until it exists. Import path is a variable so tsc
// does not statically resolve the not-yet-present module.

import { useEffect, useState, type ComponentType } from "react";

type PipelineComponent = ComponentType<Record<string, never>>;

function isComponent(x: unknown): x is PipelineComponent {
  return typeof x === "function";
}

export function PipelinePanelMount() {
  const [Panel, setPanel] = useState<PipelineComponent | null>(null);

  useEffect(() => {
    let alive = true;
    const path = "./pipeline-panel/index.js";
    import(/* @vite-ignore */ path)
      .then((mod: unknown) => {
        if (!alive) return;
        const candidate =
          (mod as { PipelinePanel?: unknown }).PipelinePanel ??
          (mod as { default?: unknown }).default;
        if (isComponent(candidate)) setPanel(() => candidate);
      })
      .catch(() => {
        /* not present yet — expected */
      });
    return () => {
      alive = false;
    };
  }, []);

  if (Panel) return <Panel />;

  return (
    <div className="pipeline-mount">
      <div className="pipeline-mount__title">On-device pipeline</div>
      OpenMed NER + PHI redaction panel mounts here (demo beat 3). Built by a
      parallel workstream in <code>src/pipeline-panel/</code>.
    </div>
  );
}
