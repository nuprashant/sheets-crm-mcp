import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

type LeadStatus = "New" | "Contacted" | "Qualified" | "Won" | "Lost";

interface Lead {
  name: string;
  email: string;
  company: string;
  status: LeadStatus;
  /** YYYY-MM-DD */
  last_contact: string;
}

const leads: Lead[] = [
  {
    name: "Maya Thornbury",
    email: "maya.thornbury@example.com",
    company: "Bluefern Logistics",
    status: "New",
    last_contact: "2026-12-21",
  },
  {
    name: "Owen Castellane",
    email: "owen.castellane@example.com",
    company: "Harrowgate Dental",
    status: "Contacted",
    last_contact: "2026-12-15",
  },
  {
    name: "Priya Venkataswami",
    email: "priya.venkataswami@example.com",
    company: "Lumen & Oak Interiors",
    status: "Qualified",
    last_contact: "2026-12-09",
  },
  {
    name: "Tomas Lindqvarn",
    email: "tomas.lindqvarn@example.com",
    company: "Northpier Coffee",
    status: "Won",
    last_contact: "2026-11-27",
  },
  {
    name: "Adaeze Okonwell",
    email: "adaeze.okonwell@example.com",
    company: "Quillstone Legal",
    status: "Lost",
    last_contact: "2026-10-30",
  },
];

const server = new McpServer({ name: "sheets-crm-mcp", version: "1.0.0" });

server.registerTool(
  "list_leads",
  {
    title: "List leads",
    description:
      "List all CRM leads as a JSON array. Each lead has name, email, company, " +
      "status (New, Contacted, Qualified, Won or Lost) and last_contact (YYYY-MM-DD).",
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async () => ({
    content: [{ type: "text", text: JSON.stringify(leads, null, 2) }],
  }),
);

// stdout carries the MCP protocol, so all logging must go to stderr.
try {
  await server.connect(new StdioServerTransport());
  console.error("sheets-crm-mcp running on stdio");
} catch (error) {
  console.error("Failed to start sheets-crm-mcp:", error);
  process.exit(1);
}
