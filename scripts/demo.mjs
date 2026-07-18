#!/usr/bin/env node
// eMed Sentinel — one-command demo boot (PRD P0-10, Workstream E).
//
// Seeds fixture state, boots the server + web concurrently, waits for health
// checks, then prints (and optionally opens with --open) the four demo windows:
//   1. Patient web        http://localhost:5173
//   2. Clinician queue    http://localhost:5173/clinic  (proxied → server /clinic)
//   3. WhatsApp simulator  (in-app pane; PRD §3.2 fallback)
//   4. MCP registration    (Skybridge tunnel URL / instructions)
//
// Zero external deps (pure Node ≥20). Works from a fresh clone after
// `pnpm install`. Degrades gracefully: it boots whatever exists and warns
// (never hard-fails) when an app or an optional URL is missing.
//
// Flags:
//   --open        open the demo windows in the default browser
//   --no-web      boot the server only (useful for MCP-only work)
//   --no-server   boot the web only
//   --timeout=N   health-check timeout in seconds (default 90)

import { spawn } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import process from "node:process";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

/* ----------------------------------------------------------------- colours */
const useColor = process.stdout.isTTY && process.env.NO_COLOR === undefined;
const paint = (code) => (s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
const c = {
  bold: paint("1"),
  dim: paint("2"),
  red: paint("31"),
  green: paint("32"),
  yellow: paint("33"),
  blue: paint("34"),
  magenta: paint("35"),
  cyan: paint("36"),
  gray: paint("90"),
};
const icon = { ok: c.green("OK"), warn: c.yellow("!"), err: c.red("x"), info: c.cyan(">") };
const log = (...a) => console.log(...a);
const stamp = () => c.gray(new Date().toLocaleTimeString());

/* -------------------------------------------------------------------- args */
const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const OPEN = has("--open");
const RUN_WEB = !has("--no-web");
const RUN_SERVER = !has("--no-server");
const timeoutArg = args.find((a) => a.startsWith("--timeout="));
const HEALTH_TIMEOUT_S = timeoutArg ? Number(timeoutArg.split("=")[1]) : 90;

/* ------------------------------------------------------------------ config */
// Load .env (best-effort) so ports / tunnel URL line up with the apps.
function loadEnv() {
  const file = join(ROOT, ".env");
  if (!existsSync(file)) return;
  for (const raw of readFileSync(file, "utf8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    // strip trailing inline comments and surrounding quotes
    val = val.replace(/\s+#.*$/, "").replace(/^["']|["']$/g, "");
    if (process.env[key] === undefined) process.env[key] = val;
  }
}
loadEnv();

const SERVER_PORT = Number(process.env.SERVER_PORT ?? 3001);
const WEB_PORT = Number(process.env.WEB_PORT ?? 5173);
const HOST = "localhost";
const WEB_URL = `http://${HOST}:${WEB_PORT}`;
const SERVER_URL = `http://${HOST}:${SERVER_PORT}`;
const CLINIC_URL = `${WEB_URL}/clinic`;
// WhatsApp simulator pane lives in the web app (Workstream D). Override with env.
const WHATSAPP_SIM_URL = process.env.WHATSAPP_SIM_URL ?? `${WEB_URL}/whatsapp`;
// MCP registration URL comes from `skybridge dev` (Workstream A) via SKYBRIDGE_TUNNEL.
const MCP_URL = process.env.SKYBRIDGE_TUNNEL || "";

/* ------------------------------------------------------------- child procs */
const children = [];
function boot(name, color, script) {
  log(`${stamp()} ${icon.info} starting ${color(name)} …`);
  const child = spawn("pnpm", ["--filter", script.filter, script.task], {
    cwd: ROOT,
    env: { ...process.env, FORCE_COLOR: useColor ? "1" : "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const prefix = color(`[${name}]`);
  const pipe = (stream, sink) => {
    let buf = "";
    stream.on("data", (d) => {
      buf += d.toString();
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const l of lines) sink(`${prefix} ${l}`);
    });
  };
  pipe(child.stdout, (l) => log(l));
  pipe(child.stderr, (l) => log(l));
  child.on("exit", (code, signal) => {
    if (signal || shuttingDown) return;
    log(`${stamp()} ${icon.err} ${color(name)} exited (code ${code})`);
  });
  children.push({ name, child });
  return child;
}

/* ---------------------------------------------------------- health-checks */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function probe(url, ok) {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(t);
    return ok ? ok(res) : res.ok;
  } catch {
    return false;
  }
}

async function waitFor(label, url, ok) {
  const deadline = Date.now() + HEALTH_TIMEOUT_S * 1000;
  process.stdout.write(`${stamp()} ${icon.info} waiting for ${c.bold(label)} `);
  while (Date.now() < deadline) {
    if (await probe(url, ok)) {
      log(c.green("ready"));
      return true;
    }
    process.stdout.write(c.gray("."));
    await sleep(1000);
  }
  log(c.yellow(" timed out"));
  return false;
}

/* ---------------------------------------------------------------- opening */
function openUrl(url) {
  const cmd =
    process.platform === "darwin" ? "open" : process.platform === "win32" ? "start" : "xdg-open";
  try {
    spawn(cmd, [url], { stdio: "ignore", detached: true, shell: process.platform === "win32" }).unref();
  } catch {
    /* ignore — printed below regardless */
  }
}

/* -------------------------------------------------------------------- main */
let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  log(`\n${stamp()} ${icon.info} shutting down …`);
  for (const { child } of children) child.kill("SIGTERM");
  setTimeout(() => process.exit(0), 500);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

function banner() {
  log("");
  log(c.bold(c.cyan("  ╔══════════════════════════════════════════════╗")));
  log(c.bold(c.cyan("  ║   eMed Sentinel — demo boot                    ║")));
  log(c.bold(c.cyan("  ╚══════════════════════════════════════════════╝")));
  log(c.gray("  three-layer standing care agent · golden-path in docs/runbook.md"));
  log("");
}

function windowList({ serverUp, webUp }) {
  // note = always-useful description; fallback = shown instead of a URL when down.
  const row = (n, title, url, note, fallback) => {
    const up = url && url.startsWith("http");
    const bullet = up ? c.green(`${n}.`) : c.yellow(`${n}.`);
    log(`   ${bullet} ${c.bold(title)}`);
    log(`      ${up ? c.cyan(url) : c.yellow(fallback ?? "not available")}`);
    log(`      ${c.gray(note)}`);
  };
  log("");
  log(c.bold("  ┌─ Demo windows ─────────────────────────────────┐"));
  row(1, "Patient web (device sim)", webUp ? WEB_URL : "", "signal sim · detectors · entity pipeline (Acts 1–2)", "web app not up — see logs above");
  row(2, "Clinician queue", webUp ? CLINIC_URL : "", "review inbox — Approve/Adjust (Act 3)", "web app not up — see logs above");
  row(
    3,
    "WhatsApp simulator",
    webUp ? WHATSAPP_SIM_URL : "",
    "in-app pane (PRD §3.2 fallback); set WHATSAPP_SIM_URL to override",
    "web app not up — see logs above",
  );
  if (MCP_URL) {
    row(4, "MCP registration (Claude)", MCP_URL, "Claude → Settings → Connectors → Add remote MCP", "");
  } else {
    log(`   ${c.yellow("4.")} ${c.bold("MCP registration (Claude)")}`);
    log(`      ${c.yellow("SKYBRIDGE_TUNNEL not set")}`);
    log(`      ${c.gray("run `pnpm --filter sentinel-server skybridge dev`, copy the tunnel URL")}`);
    log(`      ${c.gray("into .env as SKYBRIDGE_TUNNEL, then add it in Claude → Settings →")}`);
    log(`      ${c.gray("Connectors → Add remote MCP. See docs/runbook.md (Act 3).")}`);
  }
  log(c.bold("  └────────────────────────────────────────────────┘"));
  log("");
  if (!serverUp) log(`  ${icon.warn} ${c.yellow("server health check failed — API-backed beats will not work")}`);
  log(`  ${c.gray("Press Ctrl-C to stop everything.")}`);
  log("");
}

async function seedState() {
  // Reset the Daily Card to the "steady" opening state so every rehearsal
  // starts from the same beat. Best-effort — never blocks the demo.
  try {
    const res = await fetch(`${SERVER_URL}/api/card/state`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ state: "steady" }),
    });
    if (res.ok) log(`${stamp()} ${icon.ok} seeded card state → ${c.bold("steady")}`);
    else log(`${stamp()} ${icon.warn} could not seed card state (HTTP ${res.status}) — continuing`);
  } catch {
    log(`${stamp()} ${icon.warn} could not reach server to seed state — continuing`);
  }
}

async function main() {
  banner();

  if (RUN_SERVER) boot("server", c.blue, { filter: "sentinel-server", task: "dev" });
  else log(`${stamp()} ${icon.warn} ${c.yellow("--no-server: skipping server")}`);

  if (RUN_WEB) boot("web", c.green, { filter: "sentinel-web", task: "dev" });
  else log(`${stamp()} ${icon.warn} ${c.yellow("--no-web: skipping web")}`);

  let serverUp = !RUN_SERVER;
  let webUp = !RUN_WEB;

  if (RUN_SERVER) {
    serverUp = await waitFor(
      "server /api/health",
      `${SERVER_URL}/api/health`,
      async (res) => res.ok && (await res.json().catch(() => ({})))?.ok === true,
    );
    if (serverUp) await seedState();
  }
  if (RUN_WEB) {
    webUp = await waitFor("web dev server", WEB_URL, (res) => res.status < 500);
  }

  windowList({ serverUp, webUp });

  if (OPEN) {
    const urls = [];
    if (webUp) urls.push(WEB_URL, CLINIC_URL, WHATSAPP_SIM_URL);
    if (MCP_URL) urls.push(MCP_URL);
    for (const u of urls) {
      log(`${stamp()} ${icon.info} opening ${c.cyan(u)}`);
      openUrl(u);
      await sleep(300);
    }
  } else {
    log(`  ${c.gray("(re-run with")} ${c.bold("--open")} ${c.gray("to launch these in your browser)")}`);
    log("");
  }

  // Keep the process alive so the child servers keep running.
}

main().catch((err) => {
  log(`${icon.err} ${c.red(String(err?.stack ?? err))}`);
  shutdown();
});
