/** Register the model-caching service worker (P1-6). Safe no-op outside browsers. */
export async function registerPipelineServiceWorker(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("/sw.js");
  } catch {
    // SW is a progressive enhancement — never block the demo on it.
  }
}
