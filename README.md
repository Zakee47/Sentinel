<h1 align="center">eMed Sentinel</h1>

<p align="center">
  <b>Spot patterns on the device. Put care decisions in a clinician’s hands.</b><br/>
  <sub>A chronic-care prototype that connects a patient-side simulator, a Daily Card, and a clinician review queue.</sub>
</p>

<p align="center">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178c6?style=flat-square&amp;logo=typescript&amp;logoColor=white"/>
  <img alt="React" src="https://img.shields.io/badge/React-149eca?style=flat-square&amp;logo=react&amp;logoColor=white"/>
  <img alt="Vite" src="https://img.shields.io/badge/Vite-646cff?style=flat-square&amp;logo=vite&amp;logoColor=white"/>
  <img alt="Skybridge MCP" src="https://img.shields.io/badge/MCP-Skybridge-136b58?style=flat-square"/>
  <img alt="Vitest" src="https://img.shields.io/badge/Vitest-3d661e?style=flat-square&amp;logo=vitest&amp;logoColor=white"/>
</p>

<p align="center">
  <img src="docs/assets/sentinel-replay.gif" alt="Patient device jumps to day 9 and logs locally detected events with airplane mode on" width="880"/><br/>
  <sub>Local app recording · “Jump to day 9” replays bundled demo data; airplane mode keeps the events on the device.</sub>
</p>

<p align="center">
  <a href="#pipeline-at-a-glance">Pipeline</a> ·
  <a href="#demo">Demo</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="docs/runbook.md">Runbook</a> ·
  <a href="docs/mcp-setup.md">MCP setup</a>
</p>

---

## The problem

An isolated blood-pressure reading, glucose value, or missed dose tells less than a pattern across several days. Sentinel uses a bundled patient scenario to show how those signals can be replayed and checked in the browser, with event summaries shared when networking is enabled instead of sending the full signal stream. The server can update a Daily Card and draft requests for a clinician to review; its MCP action tools do not carry out those requests.

## Pipeline at a glance

```mermaid
flowchart LR
    F["Signal fixtures"] --> D["Browser detectors"]
    D -->|"Summary when online"| S["REST + MCP"]
    S --> C["Daily Card"]
    S -->|"Draft only"| Q["Clinician queue"]
    Q -->|"Approve or adjust"| C
```

| Stage | What it does |
| --- | --- |
| **Detect** | The [signal simulator](apps/sentinel-web/src/signal-simulator.ts) replays bundled readings. [Browser detectors](apps/sentinel-web/src/detectors/index.ts) check for a blood-pressure surge, a glucose trend, and disengagement from the GLP-1 program. |
| **Share** | The [patient app](apps/sentinel-web/src/App.tsx) keeps detector events local in airplane mode and posts [event summaries](packages/shared-types/src/sentinel-event.ts) when online. A separate [OpenMed pipeline](apps/sentinel-web/src/openmed-pipeline.ts) demonstrates local redaction and entity extraction for text. |
| **Present** | The [REST API](apps/sentinel-server/src/rest.ts) sets the Daily Card to attention on a non-informational event. The [MCP view](apps/sentinel-server/src/views/daily-card.tsx) displays the card spec as JSON; the [browser gallery](apps/sentinel-web/src/dev-cards/DevCards.tsx) renders fixture cards with the [shared React component](packages/card-ui/src/index.tsx). |
| **Review** | [MCP action handlers](apps/sentinel-server/src/lib/tools.ts) draft kit orders, dose-change requests, and escalations. The [clinician UI](apps/sentinel-server/src/clinic/app.js) shows the evidence and lets a reviewer approve, adjust, or decline. Approval or adjustment sets the demo card to resolved. |

## Demo

These screenshots are from the app running locally with bundled fixtures, not live patient data or an MCP host.

| Daily Card gallery | Clinician review |
| --- | --- |
| <img src="docs/assets/daily-cards.png" alt="Browser gallery showing the four Daily Card fixture states" width="440"/> | <img src="docs/assets/clinician-review.png" alt="Clinician review page showing a seeded request and its evidence timeline" width="440"/> |
| Four fixture states rendered in the browser. | A seeded review item with blood-pressure, glucose, and adherence evidence. |

## Quick start

Use **Node.js 22+** and **pnpm 9.15.9**, as specified in [`package.json`](package.json). The bundled demo does not need database credentials or API keys.

```bash
pnpm install --frozen-lockfile
pnpm dev:all
```

| Open | Try |
| --- | --- |
| [Patient device](http://localhost:5173/) | Leave airplane mode on and select **Jump to day 9** to see local events. |
| [Daily Card gallery](http://localhost:5173/#/dev/cards) | Compare the steady, attention, attention-in-Claude, and resolved fixture states. |
| [Clinician review](http://localhost:3001/clinic/) | Open the seeded queue item to see the evidence timeline and review controls. |
| [MCP endpoint](http://localhost:3001/mcp) | Use an MCP client with Streamable HTTP. See the [setup and smoke test](docs/mcp-setup.md). |

Run the workspace tests from the repo root:

```bash
pnpm test
```
