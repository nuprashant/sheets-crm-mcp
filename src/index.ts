import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { runTool } from "./errors.js";
import { byStatus, emailSchema, findByEmail, statusSchema } from "./leads.js";
import { getLeads } from "./sheets.js";

const server = new McpServer({ name: "sheets-crm-mcp", version: "1.0.0" });

const annotations = { readOnlyHint: true, openWorldHint: true };

const text = (value: string) => ({
  content: [{ type: "text" as const, text: value }],
});
const json = (value: unknown) => text(JSON.stringify(value, null, 2));

server.registerTool(
  "list_leads",
  {
    title: "List leads",
    description:
      "Get every lead in the CRM Google Sheet, in sheet order. Use this for " +
      "questions about the whole pipeline (totals, counts per status, who was " +
      "contacted least recently) or to look someone up by name or company, " +
      "since no other tool searches those fields. If you have the lead's exact " +
      "email, use find_lead; if you only need leads in one status, use " +
      "leads_by_status. Returns a JSON array of leads with name, email, company, " +
      "status (normally New, Contacted, Qualified, Won or Lost) and last_contact " +
      "(date of last contact, normally YYYY-MM-DD). Empty cells are empty " +
      "strings. Read-only.",
    annotations,
  },
  () => runTool(async () => json(await getLeads())),
);

server.registerTool(
  "find_lead",
  {
    title: "Find lead by email",
    description:
      "Look up one lead in the CRM Google Sheet by email address. Use this when " +
      "you know the person's full email and want their company, status or last " +
      "contact date, or want to check whether that email is already a lead. The " +
      "whole address must match, ignoring case; partial addresses, names and " +
      "domains will not match, so use list_leads for those. Returns one JSON " +
      "object with name, email, company, status and last_contact, or a message " +
      "saying no lead has that email. If several rows share the email, only the " +
      "first is returned. Read-only.",
    inputSchema: {
      email: emailSchema.describe(
        "Full email address of the lead, e.g. jane@example.com",
      ),
    },
    annotations,
  },
  ({ email }) =>
    runTool(async () => {
      const lead = findByEmail(await getLeads(), email);
      return lead ? json(lead) : text(`No lead found with email ${email}.`);
    }),
);

server.registerTool(
  "leads_by_status",
  {
    title: "List leads by status",
    description:
      "Get all leads in the CRM Google Sheet that are at one pipeline status. " +
      "Use this for questions about a single stage, such as which leads are new, " +
      "which are qualified, or which deals were won or lost. To compare or count " +
      "across several statuses, call list_leads once instead. Returns a JSON " +
      "array of leads with name, email, company, status and last_contact; an " +
      "empty array means no lead has that status. Read-only.",
    inputSchema: {
      status: statusSchema.describe("The pipeline status to filter by"),
    },
    annotations,
  },
  ({ status }) =>
    runTool(async () => json(byStatus(await getLeads(), status))),
);

// stdout carries the MCP protocol, so all logging must go to stderr.
try {
  await server.connect(new StdioServerTransport());
  console.error("sheets-crm-mcp running on stdio");
} catch (error) {
  console.error("Failed to start sheets-crm-mcp:", error);
  process.exit(1);
}
