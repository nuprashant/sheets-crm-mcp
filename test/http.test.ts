import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/http.js";

const TOKEN = "test-token";

let listener: Server;
let url: string;

beforeAll(async () => {
  await new Promise<void>((resolve, reject) => {
    listener = createApp(TOKEN).listen(0, "127.0.0.1", (error) =>
      error ? reject(error) : resolve(),
    );
  });
  url = `http://127.0.0.1:${(listener.address() as AddressInfo).port}/mcp`;
});

afterAll(async () => {
  await new Promise((resolve) => listener.close(resolve));
});

const listTools = (authorization?: string) =>
  fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(authorization === undefined ? {} : { Authorization: authorization }),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });

describe("POST /mcp", () => {
  it.each([
    ["a missing token", undefined],
    ["a wrong token", "Bearer wrong-token"],
    ["an empty token", "Bearer "],
    ["the token without Bearer", TOKEN],
  ])("returns 401 with a JSON error for %s", async (_name, authorization) => {
    const response = await listTools(authorization);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: "Unauthorized: missing or invalid bearer token",
    });
  });

  it("serves the tools for the right token, on every request", async () => {
    for (let i = 0; i < 2; i++) {
      const response = await listTools(`Bearer ${TOKEN}`);
      expect(response.status).toBe(200);
      const body = await response.text();
      for (const tool of ["list_leads", "find_lead", "leads_by_status"]) {
        expect(body).toContain(`"name":"${tool}"`);
      }
    }
  });
});
