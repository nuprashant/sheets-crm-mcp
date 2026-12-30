import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

/** An error whose message we wrote ourselves, so it is safe to show to the model. */
export class UserFacingError extends Error {
  override name = "UserFacingError";
}

/** The HTTP status of a failed Google request, or undefined if there was no response. */
export function httpStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const { status, response } = error as {
    status?: unknown;
    response?: { status?: unknown };
  };
  if (typeof status === "number") return status;
  return typeof response?.status === "number" ? response.status : undefined;
}

/**
 * Runs a tool handler and turns anything it throws into an isError result.
 * Messages of unexpected errors are withheld: they come from libraries that
 * handle the service account key and could quote it.
 */
export async function runTool(
  handler: () => Promise<CallToolResult>,
): Promise<CallToolResult> {
  try {
    return await handler();
  } catch (error) {
    const message =
      error instanceof UserFacingError
        ? error.message
        : "Unexpected error while reading leads. Check that GOOGLE_SA_KEY_PATH " +
          "and SHEET_ID are correct, then restart the server and try again.";
    return { content: [{ type: "text", text: message }], isError: true };
  }
}
