// Self-contained dev entry for /pipeline.html — lets the panel run without App.tsx
// (owned by a parallel session). App.tsx should simply mount <PipelinePanel/>.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@sentinel/card-ui/tokens.css";
import { PipelinePanel } from "./PipelinePanel";
import { registerPipelineServiceWorker } from "./register-sw";

void registerPipelineServiceWorker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <div
      style={{
        minHeight: "100vh",
        background: "var(--em-paper)",
        padding: "calc(var(--space) * 4)",
        boxSizing: "border-box",
      }}
    >
      <PipelinePanel />
    </div>
  </StrictMode>,
);
