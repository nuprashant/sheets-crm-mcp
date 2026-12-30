import { createHash, timingSafeEqual } from "node:crypto";
import { realpathSync } from "node:fs";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express, {
  type ErrorRequestHandler,
  type Express,
  type RequestHandler,
} from "express";
import { httpStatus } from "./errors.js";
import { buildServer } from "./server.js";

const sha256 = (value: string) => createHash("sha256").update(value).digest();

/** Rejects requests without the right bearer token. Never log the header or the token. */
function requireToken(token: string): RequestHandler {
  const expected = sha256(`Bearer ${token}`);
  return (req, res, next) => {
    // Hashing gives both sides the same length, which timingSafeEqual needs.
    if (timingSafeEqual(sha256(req.headers.authorization ?? ""), expected)) {
      next();
      return;
    }
    res
      .status(401)
      .set("WWW-Authenticate", "Bearer")
      .json({ error: "Unauthorized: missing or invalid bearer token" });
  };
}

const rpcError = (code: number, message: string) => ({
  jsonrpc: "2.0",
  error: { code, message },
  id: null,
});

const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  const status = httpStatus(error);
  const isClientError = status !== undefined && status >= 400 && status < 500;
  if (!isClientError) console.error("Error handling MCP request:", error);

  if (res.headersSent) {
    next(error);
  } else if (isClientError) {
    // From express.json(): malformed JSON, body too large and so on.
    res.status(status).json(rpcError(-32700, "Could not read the request body"));
  } else {
    res.status(500).json(rpcError(-32603, "Internal server error"));
  }
};

export function createApp(token: string): Express {
  const app = express();
  app.disable("x-powered-by");

  // Runs before the body is parsed, so unauthenticated bodies are never read.
  app.use("/mcp", requireToken(token));

  // Each request gets its own server and transport. Leaving out the transport's
  // sessionIdGenerator option is what makes it stateless.
  app.post("/mcp", express.json(), async (req, res) => {
    const server = buildServer();
    const transport = new StreamableHTTPServerTransport();
    res.on("close", () => {
      // Closes the transport too, once connected.
      server.close().catch((error: unknown) => {
        console.error("Error closing MCP server:", error);
      });
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });

  // No sessions, so there is no GET stream to open or session to DELETE.
  app.all("/mcp", (_req, res) => {
    res.status(405).set("Allow", "POST").json(rpcError(-32000, "Method not allowed"));
  });

  app.use(handleError);
  return app;
}

function fail(message: string): never {
  console.error(`Failed to start sheets-crm-mcp: ${message}`);
  process.exit(1);
}

function main(): void {
  const token = process.env.MCP_TOKEN?.trim();
  if (!token) fail("environment variable MCP_TOKEN is not set.");

  const port = Number(process.env.PORT?.trim() || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    fail("PORT must be a whole number from 1 to 65535.");
  }

  // All interfaces, so the port is reachable from outside a Docker container.
  createApp(token).listen(port, "0.0.0.0", (error) => {
    if (error) fail(error.message);
    console.error(`sheets-crm-mcp listening on port ${port}`);
  });
}

// Only start when run directly, not when imported by tests.
if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename) {
  main();
}
