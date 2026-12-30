import { describe, expect, it, vi } from "vitest";
import { runTool, UserFacingError } from "../src/errors.js";
import {
  byStatus,
  emailSchema,
  findByEmail,
  LEAD_STATUSES,
  statusSchema,
  type Lead,
  type LeadStatus,
} from "../src/leads.js";
import { withRetry } from "../src/retry.js";

const lead = (name: string, email: string, status: string): Lead => ({
  name,
  email,
  company: "Acme",
  status,
  last_contact: "2026-12-01",
});

const jane = lead("Jane", "Jane@Example.com", "New");
const raj = lead("Raj", "raj@example.com", "Won");
const mei = lead("Mei", "mei@example.com", "new");
const janeAgain = lead("Jane again", "jane@example.com", "Lost");
const leads = [jane, raj, mei, janeAgain];

describe("findByEmail", () => {
  it("ignores case and outer whitespace, and returns the first match", () => {
    expect(findByEmail(leads, " JANE@example.com ")).toBe(jane);
  });

  it("returns undefined for unknown and partial addresses", () => {
    expect(findByEmail(leads, "nobody@example.com")).toBeUndefined();
    expect(findByEmail(leads, "raj@example")).toBeUndefined();
    expect(findByEmail([], "raj@example.com")).toBeUndefined();
  });
});

describe("byStatus", () => {
  it("returns matching leads in order, ignoring case in the sheet", () => {
    expect(byStatus(leads, "New")).toEqual([jane, mei]);
  });

  it("returns an empty list when nothing matches", () => {
    expect(byStatus(leads, "Qualified")).toEqual([]);
  });

  it("returns an empty list for a wrong status", () => {
    expect(byStatus(leads, "Pending" as LeadStatus)).toEqual([]);
  });
});

describe("input schemas", () => {
  it("accepts every valid status", () => {
    for (const status of LEAD_STATUSES) {
      expect(statusSchema.parse(status)).toBe(status);
    }
  });

  it.each(["Pending", "new", "", undefined])(
    "rejects the wrong status %j and lists the valid ones",
    (status) => {
      const result = statusSchema.safeParse(status);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe(
        "status must be one of: New, Contacted, Qualified, Won, Lost",
      );
    },
  );

  it("accepts and trims an email", () => {
    expect(emailSchema.parse(" jane@example.com ")).toBe("jane@example.com");
  });

  it.each(["jane", "jane@", "@example.com", "", undefined])(
    "rejects %j as an email",
    (email) => {
      const result = emailSchema.safeParse(email);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toMatch(/full email address/);
    },
  );
});

describe("withRetry", () => {
  const httpError = (status: number) =>
    Object.assign(new Error(`HTTP ${status}`), { status });
  const fakeSleep = () => vi.fn(async (_ms: number) => {});

  it("does not wait when the first call succeeds", async () => {
    const sleep = fakeSleep();
    await expect(withRetry(async () => "ok", sleep)).resolves.toBe("ok");
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries 429 and 5xx, then returns the result", async () => {
    const sleep = fakeSleep();
    const fn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(httpError(429))
      .mockRejectedValueOnce(httpError(503))
      .mockResolvedValue("ok");
    await expect(withRetry(fn, sleep)).resolves.toBe("ok");
    expect(sleep.mock.calls).toEqual([[1000], [2000]]);
  });

  it.each([429, 500, 599])(
    "gives up on %i after waiting 1s, 2s and 4s",
    async (status) => {
      const sleep = fakeSleep();
      const fn = vi.fn(async () => {
        throw httpError(status);
      });
      const error = await withRetry(fn, sleep).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(UserFacingError);
      expect((error as Error).message).toContain(
        `after 4 attempts (HTTP ${status})`,
      );
      expect(fn).toHaveBeenCalledTimes(4);
      expect(sleep.mock.calls).toEqual([[1000], [2000], [4000]]);
    },
  );

  it.each([httpError(403), httpError(404), new Error("no response")])(
    "rethrows other errors at once: %s",
    async (error) => {
      const sleep = fakeSleep();
      const fn = vi.fn(async () => {
        throw error;
      });
      await expect(withRetry(fn, sleep)).rejects.toBe(error);
      expect(fn).toHaveBeenCalledTimes(1);
      expect(sleep).not.toHaveBeenCalled();
    },
  );
});

describe("runTool", () => {
  it("passes a successful result through", async () => {
    const result = { content: [{ type: "text" as const, text: "ok" }] };
    await expect(runTool(async () => result)).resolves.toBe(result);
  });

  it("returns our own messages as isError", async () => {
    const result = await runTool(async () => {
      throw new UserFacingError("Share the sheet.");
    });
    expect(result).toEqual({
      content: [{ type: "text", text: "Share the sheet." }],
      isError: true,
    });
  });

  it("does not leak the text of unexpected errors", async () => {
    const result = await runTool(async () => {
      throw new Error("bad key: -----BEGIN PRIVATE KEY-----");
    });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result)).not.toContain("PRIVATE KEY");
    expect(JSON.stringify(result)).toContain("GOOGLE_SA_KEY_PATH");
  });
});
