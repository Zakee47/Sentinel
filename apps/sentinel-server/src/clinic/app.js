// Clinician review queue app: inbox list -> detail (EvidenceChart) -> Approve/Adjust/Decline.
import { renderEvidenceChart } from "/clinic/evidence-chart.js";

const CLINICIAN = "Dr Patel";
const app = document.getElementById("app");

const REQUEST_ICONS = {
  request_titration: "⚖",
  order_test_kit: "🧪",
  escalate_to_clinician: "➤",
};

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function age(iso) {
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (mins < 60) return `${mins}m`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs}h`;
  return `${Math.round(hrs / 24)}d`;
}

function requestIcon(item) {
  return REQUEST_ICONS[item.request.tool] ?? "•";
}

function bundleOf(item) {
  const b = item.request.input?.bundle;
  return Array.isArray(b) ? b : null;
}

async function fetchQueue() {
  const res = await fetch("/api/queue");
  return res.json();
}

async function patchItem(id, body) {
  const res = await fetch(`/api/queue/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`PATCH failed: ${res.status}`);
  return res.json();
}

/* ---------- inbox ---------- */

function renderInbox(items) {
  const pending = items.filter((i) => i.status === "pending");
  const resolved = items.filter((i) => i.status !== "pending");
  const rows = [...pending, ...resolved];
  app.innerHTML = `
    <h1>Review queue <span class="inbox-count">${pending.length} pending</span></h1>
    <div class="inbox" role="list">
      ${rows.length === 0 ? `<div class="empty">Nothing waiting for review.</div>` : rows.map(rowHtml).join("")}
    </div>`;
  for (const btn of app.querySelectorAll(".row")) {
    btn.addEventListener("click", () => {
      history.pushState({}, "", `/clinic/${btn.dataset.id}`);
      route();
    });
  }
}

function rowHtml(item) {
  const sev = item.evidence.events.some((e) => e.severity === "urgent")
    ? "urgent"
    : item.evidence.events.some((e) => e.severity === "attention")
      ? "attention"
      : "info";
  const right =
    item.status === "pending"
      ? `<span class="row-age">${age(item.created_at)}</span>`
      : `<span class="row-status status-${item.status}">${esc(item.status)}</span>`;
  return `
    <button class="row" role="listitem" data-id="${esc(item.id)}">
      <span class="row-patient">
        <span class="req-icon" aria-hidden="true">${requestIcon(item)}</span>
        <span class="patient-name">${esc(item.patient_display)}</span>
      </span>
      <span class="sev-dot sev-${sev}" title="severity: ${sev}"></span>
      <span class="row-summary">${esc(item.draft_summary)}</span>
      ${right}
    </button>`;
}

/* ---------- detail ---------- */

function renderDetail(item) {
  const bundle = bundleOf(item);
  app.innerHTML = `
    <button class="back">← Back to queue</button>
    <div class="detail-head">
      <h1>${esc(item.patient_display)}</h1>
      <span class="meta">${esc(item.request.tool)} · ${esc(item.origin)} · ${age(item.created_at)} ago</span>
    </div>

    <section class="panel">
      <h2>Fused evidence — ${esc(String(item.evidence.events.length))} signals on one timeline</h2>
      ${renderEvidenceChart(item.evidence)}
      <ul class="event-list">
        ${item.evidence.events
          .map(
            (e) => `<li><span class="event-kind">${esc(e.kind)}</span><span class="event-summary">${esc(e.summary)}</span></li>`
          )
          .join("")}
      </ul>
    </section>

    <section class="panel">
      <blockquote class="draft">
        <span class="draft-attr">Sentinel suggests — draft for clinician review, not clinical advice</span>
        ${esc(item.draft_summary)}
        ${
          bundle
            ? `<ul class="bundle">${bundle
                .map((b) => `<li><span class="tool">${esc(b.tool)}</span><span>${esc(b.summary)}</span></li>`)
                .join("")}</ul>`
            : ""
        }
      </blockquote>
    </section>

    <section class="panel" id="action-panel">${actionPanelHtml(item)}</section>`;

  app.querySelector(".back").addEventListener("click", () => {
    history.pushState({}, "", "/clinic/");
    route();
  });
  wireActions(item);
}

function actionPanelHtml(item) {
  if (item.status !== "pending") {
    const verb = item.status === "approved" ? "Approved" : item.status === "adjusted" ? "Adjusted" : "Declined";
    return `
      <div class="stamp ${item.status === "declined" ? "declined" : ""}">${verb} — ${esc(CLINICIAN)} · ${esc(item.resolved_at ?? "")}</div>
      ${item.clinician_note ? `<div class="clinician-note-view">Note: ${esc(item.clinician_note)}</div>` : ""}`;
  }
  return `
    <div class="actions">
      <button class="btn-approve">Approve</button>
      <button class="btn-adjust">Adjust</button>
      <button class="btn-decline">Decline</button>
    </div>
    <div class="note-field" hidden>
      <label for="clinician-note">Adjustment note</label>
      <textarea id="clinician-note" placeholder="e.g. Hold 3 weeks instead of 2; skip the lipid panel."></textarea>
      <div class="note-actions">
        <button class="btn-approve" data-send-adjust>Send adjustment</button>
        <button class="btn-decline" data-cancel-adjust>Cancel</button>
      </div>
    </div>`;
}

function wireActions(item) {
  if (item.status !== "pending") return;
  const panel = app.querySelector("#action-panel");
  const note = panel.querySelector(".note-field");

  const resolve = async (status, clinician_note) => {
    const body = { status, resolved_at: new Date().toISOString() };
    if (clinician_note) body.clinician_note = clinician_note;
    const updated = await patchItem(item.id, body);
    renderDetail(updated);
  };

  panel.querySelector(".btn-approve").addEventListener("click", () => resolve("approved"));
  panel.querySelector(".btn-decline").addEventListener("click", () => resolve("declined"));
  panel.querySelector(".btn-adjust").addEventListener("click", () => {
    note.hidden = false;
    note.querySelector("textarea").focus();
  });
  note.querySelector("[data-send-adjust]").addEventListener("click", () => {
    resolve("adjusted", note.querySelector("textarea").value.trim() || undefined);
  });
  note.querySelector("[data-cancel-adjust]").addEventListener("click", () => {
    note.hidden = true;
  });
}

/* ---------- routing ---------- */

async function route() {
  const items = await fetchQueue();
  const m = location.pathname.match(/^\/clinic\/([^/]+)\/?$/);
  const id = m && m[1] !== "index.html" ? decodeURIComponent(m[1]) : null;
  const item = id ? items.find((i) => i.id === id) : null;
  if (item) renderDetail(item);
  else renderInbox(items);
}

window.addEventListener("popstate", route);
route();
