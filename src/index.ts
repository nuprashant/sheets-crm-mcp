import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { buildServer } from "./server.js";

// stdout carries the MCP protocol, so all logging must go to stderr.
try {
  await buildServer().connect(new StdioServerTransport());
  console.error("sheets-crm-mcp running on stdio");
} catch (error) {
  console.error("Failed to start sheets-crm-mcp:", error);
  process.exit(1);
}
