// Committed mirror of the generated .skybridge/views.d.ts so `pnpm typecheck`
// works on a fresh clone before `skybridge dev`/`skybridge build` has run.
// Interface merging makes the duplicate declaration harmless.
export {};

declare module "skybridge/server" {
  interface ViewNameRegistry {
    "biomarkers": true;
    "daily-card": true;
    "escalation-status": true;
    "kit-status": true;
    "titration-status": true;
  }
}
