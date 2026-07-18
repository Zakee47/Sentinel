// Workstream C1 — airplane mode (PRD §3.3 rule 1, §4 Workstream C task 4).
//
// Wraps window.fetch app-wide. While the network is DISABLED (the demo default —
// Act 1's "browser network tab is open and empty"), every fetch is rejected, so
// raw series can never leave the browser. Only when the network is enabled do the
// de-identified SentinelEvents POST to /api/events.

export class AirplaneModeError extends Error {
  constructor(url: string) {
    super(`airplane mode: blocked network request to ${url}`);
    this.name = "AirplaneModeError";
  }
}

let networkEnabled = false; // start offline: nothing leaves the device
let installed = false;
let realFetch: typeof fetch | null = null;
const listeners = new Set<(enabled: boolean) => void>();

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

export function installFetchGuard(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  realFetch = window.fetch.bind(window);
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    if (!networkEnabled) {
      return Promise.reject(new AirplaneModeError(urlOf(input)));
    }
    return realFetch!(input, init);
  }) as typeof fetch;
}

export function setNetworkEnabled(enabled: boolean): void {
  networkEnabled = enabled;
  for (const fn of listeners) fn(enabled);
}

export function isNetworkEnabled(): boolean {
  return networkEnabled;
}

export function onNetworkChange(fn: (enabled: boolean) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
