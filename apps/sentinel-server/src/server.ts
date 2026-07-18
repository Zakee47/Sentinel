import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "skybridge/server";
import {
  GetCarePlanInputSchema,
  InterpretBiomarkersInputSchema,
  OrderTestKitInputSchema,
  RequestTitrationInputSchema,
  EscalateToClinicianInputSchema,
  type SentinelEvent,
} from "@sentinel/shared-types";
import { AuditLog } from "./lib/audit.js";
import { currentCard, getCardState } from "./lib/card-state.js";
import { QueueStore } from "./lib/queue-store.js";
import {
  getCarePlan,
  interpretBiomarkers,
  orderTestKit,
  requestTitration,
  escalateToClinician,
  type ToolDeps,
} from "./lib/tools.js";
import { registerRestRoutes } from "./rest.js";
import { mountClinic } from "./routes/clinic.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_ROOT = join(__dirname, "..");

const queue = new QueueStore(process.env.QUEUE_STORE_PATH ?? join(APP_ROOT, "queue-store.json"));
const audit = new AuditLog(process.env.AUDIT_LOG_PATH ?? join(APP_ROOT, "audit.log.json"));
const events: SentinelEvent[] = [];

const deps: ToolDeps = { queue, audit, events, caller: "mcp" };

const server = new McpServer(
  { name: "emed-sentinel", version: "0.1.0" },
  { capabilities: {} },
  { json: { limit: "2mb" } }
)
  .registerTool(
    {
      name: "get_care_plan",
      description:
        "Get the patient's current eMed care plan: programme, week, conditions, medications, goals, adherence and care team. Renders the patient's Daily Card.",
      inputSchema: GetCarePlanInputSchema.shape,
      annotations: {
        title: "Get care plan",
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      },
      _meta: {
        "openai/toolInvocation/invoking": "Fetching the care plan…",
        "openai/toolInvocation/invoked": "Care plan ready.",
      },
      view: {
        component: "daily-card",
        description: "The patient's Daily Card care surface",
      },
    },
    async (input) => {
      audit.append("get_care_plan", "mcp", input);
      const plan = getCarePlan(input);
      return {
        structuredContent: plan,
        content: [
          {
            type: "text",
            text: `Week ${plan.week} of the ${plan.program} programme; adherence ${plan.adherence_pct}%. Conditions: ${plan.conditions.join(", ")}.`,
          },
        ],
        // Card spec is view-only payload (never reaches the model).
        _meta: { card: currentCard(), card_state: getCardState() },
      };
    }
  )
  .registerTool(
    {
      name: "interpret_biomarkers",
      description:
        "Interpret the patient's recent biomarkers (glucose, blood pressure, weight) in plain language, connecting conditions when relevant. Returns downsampled charts for the evidence view.",
      inputSchema: InterpretBiomarkersInputSchema.shape,
      annotations: {
        title: "Interpret biomarkers",
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      },
      _meta: {
        "openai/toolInvocation/invoking": "Reading the last 72 hours of biomarkers…",
        "openai/toolInvocation/invoked": "Biomarkers interpreted.",
      },
      view: {
        component: "biomarkers",
        description: "Plain-language biomarker summary with trend sparklines",
      },
    },
    async (input) => {
      audit.append("interpret_biomarkers", "mcp", input);
      const result = interpretBiomarkers(input);
      return {
        structuredContent: result,
        content: [{ type: "text", text: `${result.headline}\n\n${result.detail}` }],
        _meta: { result },
      };
    }
  )
  .registerTool(
    {
      name: "order_test_kit",
      description:
        "Draft an at-home test kit order (HbA1c, lipid, metabolic panel, or 7-day BP monitoring). GATED: creates a clinician review queue item; nothing is dispatched until a clinician approves.",
      inputSchema: OrderTestKitInputSchema.shape,
      annotations: {
        title: "Order test kit (clinician-gated)",
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
      _meta: {
        "openai/toolInvocation/invoking": "Drafting the kit order for clinician review…",
        "openai/toolInvocation/invoked": "Kit order queued for clinician review.",
      },
      view: {
        component: "kit-status",
        description: "Clinician-gated kit order receipt",
      },
    },
    async (input) => {
      const result = orderTestKit(input, deps);
      return {
        structuredContent: result,
        content: [
          {
            type: "text",
            text: `Kit order drafted (${result.request_id}) — status: ${result.status}. ${result.eta_if_approved}.`,
          },
        ],
        _meta: {
          receipt: {
            title: "Test kit request sent for review",
            status: result.status,
            lines: [
              "Your at-home test kit order is with your care team.",
              `${result.eta_if_approved}.`,
            ],
            reference: result.request_id,
          },
        },
      };
    }
  )
  .registerTool(
    {
      name: "request_titration",
      description:
        "Draft a medication titration request (hold / decrease / increase) with rationale and evidence. GATED: creates a clinician review queue item; the dose never changes until a clinician approves.",
      inputSchema: RequestTitrationInputSchema.shape,
      annotations: {
        title: "Request titration (clinician-gated)",
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
      _meta: {
        "openai/toolInvocation/invoking": "Drafting the titration request for clinician review…",
        "openai/toolInvocation/invoked": "Titration request queued for clinician review.",
      },
      view: {
        component: "titration-status",
        description: "Clinician-gated titration request receipt",
      },
    },
    async (input) => {
      const result = requestTitration(input, deps);
      return {
        structuredContent: result,
        content: [
          {
            type: "text",
            text: `Titration request drafted (${result.request_id}) — status: ${result.status}. Current: ${result.current_dose}; proposed: ${result.proposed}.`,
          },
        ],
        _meta: {
          receipt: {
            title: "Dose-change request sent for review",
            status: result.status,
            lines: [
              `Current dose: ${result.current_dose} — proposed: ${result.proposed}.`,
              "A clinician will look at your week before anything changes.",
            ],
            reference: result.request_id,
          },
        },
      };
    }
  )
  .registerTool(
    {
      name: "escalate_to_clinician",
      description:
        "Send a message to the patient's care team with attached evidence events. Always allowed; queued for asynchronous clinician review (no appointment needed).",
      inputSchema: EscalateToClinicianInputSchema.shape,
      annotations: {
        title: "Escalate to clinician",
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
      _meta: {
        "openai/toolInvocation/invoking": "Sending to the care team…",
        "openai/toolInvocation/invoked": "Escalation queued for the care team.",
      },
      view: {
        component: "escalation-status",
        description: "Care-team escalation receipt",
      },
    },
    async (input) => {
      const result = escalateToClinician(input, deps);
      return {
        structuredContent: result,
        content: [
          {
            type: "text",
            text: `Escalation ${result.request_id} queued — the care team responds ${result.expected_response}.`,
          },
        ],
        _meta: {
          receipt: {
            title: "Message sent to your care team",
            status: result.status,
            lines: [`They usually respond ${result.expected_response}.`],
            reference: result.request_id,
          },
        },
      };
    }
  );

registerRestRoutes(server.express, queue, events);
mountClinic(server.express, queue);

export default await server.run();

export type AppType = typeof server;
