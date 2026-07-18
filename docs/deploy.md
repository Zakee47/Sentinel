# Deploying `sentinel-server` to a stable public URL

`apps/sentinel-server` is a [Skybridge](https://github.com/alpic-ai/skybridge) MCP app
(5 eMed tools + the `daily-card` MCP App view + the Session-0 REST API). It runs with
**zero API keys** in fixture mode (`USE_FIXTURE=1`, the default), so it can be deployed
to any Node host without secrets.

For a quick, ephemeral public URL (demos, registering in Claude/ChatGPT for a few hours)
see `docs/mcp-setup.md` (the `dev:tunnel` / Cloudflare-quick-tunnel flow). This document
is about a **stable** URL that survives machine restarts.

---

## Prerequisites (all targets)

- **Node ≥ 22** — Skybridge's CLI uses `fs.globSync`. Pinned via `.node-version` (`22`).
- **pnpm 9** — declared as `packageManager` in the root `package.json`; `corepack enable`
  activates the right version.
- This is a **pnpm workspace monorepo**. `sentinel-server` depends on the workspace
  packages `@sentinel/shared-types` and `@sentinel/card-ui`, which publish **TypeScript
  source** (their `exports` point at `src/*.ts`). The build/start scripts below handle
  that (see "How the production build works").

### Environment variables

| Var | Value | Notes |
|-----|-------|-------|
| `USE_FIXTURE` | `1` | **Required for keyless deploy.** Serves the bundled FHIR + signal fixtures. Omit/`0` only if you also provide Medplum creds below. |
| `PORT` | (injected by host) | Skybridge `start` binds `process.env.PORT` (default 3000). Railway/Alpic/Render set this automatically — do not hard-code it. |
| `QUEUE_STORE_PATH` | *(optional)* | Where the clinician review queue is persisted. Defaults to `apps/sentinel-server/queue-store.json`. Set to a writable/ephemeral path on read-only FS hosts, e.g. `/tmp/queue-store.json`. |
| `AUDIT_LOG_PATH` | *(optional)* | MCP tool-call audit log. Defaults next to the app; set to `/tmp/audit.log.json` on read-only FS hosts. |
| `MEDPLUM_CLIENT_ID` / `MEDPLUM_CLIENT_SECRET` / `MEDPLUM_BASE_URL` | *(only if `USE_FIXTURE=0`)* | Live FHIR mode. Not needed for the demo. |

> Fixtures (`fixtures/`, `packages/card-ui/tokens.css`) are read via paths relative to the
> app inside the repo tree, so **deploy the whole repo**, not just `apps/sentinel-server`.

---

## Production build & start (the two commands)

Two npm scripts on `sentinel-server` wrap the Skybridge production pipeline:

```bash
# build: tsc -b (server) + vite build (views) -> apps/sentinel-server/dist
pnpm --filter sentinel-server build:prod      # = skybridge build

# start: serve dist on $PORT (MCP endpoint /mcp, DevTools /, REST /api/*, /clinic)
PORT=8080 USE_FIXTURE=1 pnpm --filter sentinel-server start:prod
# start:prod = NODE_OPTIONS=--import=tsx skybridge start
```

Verified locally end-to-end: `initialize`, `tools/list` (all 5 tools), `get_care_plan`
(returns the CardSpec), the `daily-card` view resource resolves and its hashed
Vite assets serve `200`, and `/api/queue` seeds the composite Act-3 review item.

### How the production build works (and why `--import=tsx`)

- `skybridge build` runs `tsc -b --force` (emits `dist/`, tree-preserved so the fixture
  path math in `routes/clinic.ts` / `lib/fixtures.ts` stays correct) then `vite build`
  (emits the `daily-card` view + a manifest into `dist/assets`). `dist/__entry.js`
  primes that manifest at runtime so the view references the correct hashed asset URLs.
- `dist/server.js` still `import`s the workspace packages `@sentinel/shared-types` /
  `@sentinel/card-ui`, whose `package.json` `exports` point at raw `.ts`. Plain Node
  can't load those, so `start:prod` runs Skybridge under `tsx`
  (`NODE_OPTIONS=--import=tsx`), which transpiles the workspace TS on the fly. `tsx` is
  therefore a **runtime** dependency of `sentinel-server` (not just a devDep).
- Do **not** prune devDependencies before building — `skybridge`, `vite`,
  `@vitejs/plugin-react`, and `typescript` are needed at build time. Install everything,
  build, then start (the flow the Railway config below uses).

> Follow-up (out of scope here): giving `@sentinel/*` a real JS build + `dist` `exports`
> would let `start:prod` drop the `tsx` loader. Not required for the demo.

---

## Option A — Railway (recommended; verified as far as possible without an account)

Railway gives a persistent `*.up.railway.app` URL and can deploy this monorepo with the
committed `railway.json` (Nixpacks builder). **You must supply the account/credentials**
— we did not create one.

`railway.json` (committed at repo root):

```json
{
  "build": {
    "builder": "NIXPACKS",
    "buildCommand": "corepack enable && pnpm install --frozen-lockfile && pnpm --filter sentinel-server build:prod"
  },
  "deploy": {
    "startCommand": "pnpm --filter sentinel-server start:prod",
    "restartPolicyType": "ON_FAILURE",
    "restartPolicyMaxRetries": 3
  }
}
```

Steps:

1. Push this repo to GitHub (already on `Zakee47/Sentinel`).
2. [railway.app](https://railway.app) → **New Project → Deploy from GitHub repo** →
   pick `Zakee47/Sentinel`.
3. Railway reads `railway.json` + `.node-version` (Node 22) automatically. In
   **Variables**, add `USE_FIXTURE=1` (and, if you want the queue/audit writes to survive
   the read-only image FS, `QUEUE_STORE_PATH=/tmp/queue-store.json` and
   `AUDIT_LOG_PATH=/tmp/audit.log.json`). Do **not** set `PORT` — Railway injects it.
4. **Settings → Networking → Generate Domain**. Your MCP endpoint is
   `https://<name>.up.railway.app/mcp`.
5. Smoke-test:
   ```bash
   curl -s -X POST https://<name>.up.railway.app/mcp \
     -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
     -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
   ```
   then register that URL in Claude / ChatGPT exactly as in `docs/mcp-setup.md`.

**What we verified:** the exact `buildCommand` and `startCommand` above, running under
Node 22 in fixture mode, serving `/mcp` + the DailyCard view + assets locally.
**What needs you:** a Railway account/login and clicking "Generate Domain" (steps 1–4).

### Render / Fly.io / any Nixpacks or Docker host

The same two commands work anywhere. A minimal `Dockerfile` equivalent:

```dockerfile
FROM node:22-slim
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile && pnpm --filter sentinel-server build:prod
ENV USE_FIXTURE=1 QUEUE_STORE_PATH=/tmp/queue-store.json AUDIT_LOG_PATH=/tmp/audit.log.json
CMD ["pnpm","--filter","sentinel-server","start:prod"]
# host provides PORT; skybridge start binds it
```

---

## Option B — Alpic (Skybridge's own platform)

Alpic is the company behind Skybridge and hosts Skybridge apps directly; it is the most
"native" target, and its tunnel is what `pnpm --filter sentinel-server dev:tunnel`
(`skybridge dev --tunnel`) and `npx alpic tunnel` use. **Both require logging in to an
Alpic account** (they open a browser OAuth flow), which is why this session used a
Cloudflare quick tunnel for the ephemeral URL instead.

To deploy on Alpic (requires your Alpic login — we did not create an account):

1. `npx alpic login` (opens a browser to authenticate).
2. From `apps/sentinel-server`: `npx alpic deploy` (Alpic runs the Skybridge build and
   returns a stable `*.alpic.app`-style URL). Set `USE_FIXTURE=1` in the Alpic project's
   environment.
3. Because of the monorepo/workspace-TS detail above, if Alpic's managed build runs a
   plain `skybridge build` + Node start (no `tsx`), point its **start command** at
   `pnpm --filter sentinel-server start:prod` (or set `NODE_OPTIONS=--import=tsx`) so the
   `@sentinel/*` TS packages resolve — same reasoning as the Railway path.

**What needs you:** an Alpic account + `alpic login`. Provide it (or run `npx alpic login`
in this session's browser) and this can be completed and the URL shared.

---

## Summary

| Target | Stable URL | Needs credentials? | Status |
|--------|-----------|--------------------|--------|
| Cloudflare quick tunnel (`docs/mcp-setup.md`) | ❌ ephemeral (dies on machine sleep) | No | Working now |
| Railway | ✅ | Yes — your Railway account | Config committed (`railway.json`, `.node-version`); build/start verified locally |
| Alpic | ✅ | Yes — your Alpic login | Documented; `alpic login` required |
| Docker (Render/Fly/self-host) | ✅ | Depends on host | Dockerfile provided; same verified commands |
