import { google, type sheets_v4 } from "googleapis";
import { httpStatus, UserFacingError } from "./errors.js";
import type { Lead } from "./leads.js";
import { withRetry } from "./retry.js";

const SCOPES = ["https://www.googleapis.com/auth/spreadsheets.readonly"];
const RANGE = "Leads!A2:E";

let client: sheets_v4.Sheets | undefined;

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new UserFacingError(
      `Environment variable ${name} is not set. Set it in the MCP server ` +
        "config, then restart the server.",
    );
  }
  return value;
}

/**
 * The original error is dropped on purpose: a JSON parse error can quote part
 * of the key file, and tool errors are sent to the model.
 */
const keyFileError = () =>
  new UserFacingError(
    "Could not load the service account key. Check that GOOGLE_SA_KEY_PATH " +
      "points to a readable service account JSON key file, then restart the server.",
  );

async function getClient(): Promise<sheets_v4.Sheets> {
  if (client) return client;

  const auth = new google.auth.GoogleAuth({
    keyFile: requireEnv("GOOGLE_SA_KEY_PATH"),
    scopes: SCOPES,
    // Token requests have their own built-in retries, separate from the
    // Sheets request. Turn them off so they don't stack with withRetry.
    clientOptions: { transporterOptions: { retryConfig: { retry: 0 } } },
  });

  try {
    await auth.getClient();
  } catch {
    throw keyFileError();
  }

  client = google.sheets({ version: "v4", auth });
  return client;
}

/**
 * Explains a failed Google request without quoting the original error, which
 * can carry credentials.
 */
function explain(error: unknown): UserFacingError {
  if (error instanceof UserFacingError) return error;

  // Errors from an HTTP request carry its config. Without one, no request was
  // sent: the key file is read lazily, so a bad key first fails here.
  const config = (error as { config?: { url?: unknown } } | null)?.config;
  if (!config) return keyFileError();

  const url = String(config.url ?? "");
  const status = httpStatus(error);

  if (status === 401 || (status && url.includes("oauth2.googleapis.com"))) {
    return new UserFacingError(
      `Google rejected the service account key (HTTP ${status}). Check that the ` +
        "key in GOOGLE_SA_KEY_PATH has not been deleted or disabled and that " +
        "this computer's clock is correct, then restart the server.",
    );
  }
  switch (status) {
    case 400:
      return new UserFacingError(
        'Google could not read the range (HTTP 400). Check that the sheet has a tab named "Leads" ' +
          "and that SHEET_ID is a Google Sheet, not an uploaded Excel file.",
      );
    case 403:
      return new UserFacingError(
        "No access to the sheet (HTTP 403). Share it with the service account's " +
          "email address as a Viewer, and check that the Google Sheets API is " +
          "enabled in its Google Cloud project.",
      );
    case 404:
      return new UserFacingError(
        "Sheet not found (HTTP 404). Check that SHEET_ID is the ID from the " +
          "sheet's URL, between /d/ and /edit.",
      );
    case undefined:
      return new UserFacingError(
        "Could not reach Google. Check the network connection, then try again.",
      );
    default:
      return new UserFacingError(
        `Google refused the request (HTTP ${status}). Check SHEET_ID and the ` +
          "service account's access to the sheet.",
      );
  }
}

/** Reads every lead from the sheet. Columns A-E: name, email, company, status, last contact. */
export async function getLeads(): Promise<Lead[]> {
  const spreadsheetId = requireEnv("SHEET_ID");
  const sheets = await getClient();

  let rows: unknown[][];
  try {
    const { data } = await withRetry(() =>
      sheets.spreadsheets.values.get(
        { spreadsheetId, range: RANGE },
        { retry: false }, // withRetry does the retrying
      ),
    );
    rows = data.values ?? [];
  } catch (error) {
    throw explain(error);
  }

  // The API omits trailing empty cells, so rows can be shorter than five.
  return rows
    .map((row) => {
      const cell = (index: number) => String(row[index] ?? "").trim();
      return {
        name: cell(0),
        email: cell(1),
        company: cell(2),
        status: cell(3),
        last_contact: cell(4),
      };
    })
    .filter((lead) => Object.values(lead).some((value) => value !== ""));
}
