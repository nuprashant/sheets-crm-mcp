import { google, type sheets_v4 } from "googleapis";

export const LEAD_STATUSES = [
  "New",
  "Contacted",
  "Qualified",
  "Won",
  "Lost",
] as const;

export type LeadStatus = (typeof LEAD_STATUSES)[number];

export interface Lead {
  name: string;
  email: string;
  company: string;
  /** Normally a LeadStatus, but the sheet is hand-edited so any text can appear. */
  status: string;
  /** As displayed in the sheet, expected to be YYYY-MM-DD. */
  last_contact: string;
}

const SCOPES = ["https://www.googleapis.com/auth/spreadsheets.readonly"];
const RANGE = "Leads!A2:E";

let client: sheets_v4.Sheets | undefined;

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Environment variable ${name} is not set.`);
  return value;
}

async function getClient(): Promise<sheets_v4.Sheets> {
  if (client) return client;

  const auth = new google.auth.GoogleAuth({
    keyFile: requireEnv("GOOGLE_SA_KEY_PATH"),
    scopes: SCOPES,
  });

  try {
    await auth.getClient();
  } catch {
    // The original error is dropped on purpose: a JSON parse error can quote
    // part of the key file, and tool errors are sent to the model.
    throw new Error(
      "Could not load the service account key. Check that GOOGLE_SA_KEY_PATH " +
        "points to a readable service account JSON key file.",
    );
  }

  client = google.sheets({ version: "v4", auth });
  return client;
}

/** Reads every lead from the sheet. Columns A-E: name, email, company, status, last contact. */
export async function getLeads(): Promise<Lead[]> {
  const spreadsheetId = requireEnv("SHEET_ID");
  const sheets = await getClient();
  const { data } = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: RANGE,
  });

  // The API omits trailing empty cells, so rows can be shorter than five.
  return (data.values ?? [])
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

export async function findLeadByEmail(email: string): Promise<Lead | undefined> {
  const wanted = email.trim().toLowerCase();
  return (await getLeads()).find((lead) => lead.email.toLowerCase() === wanted);
}

export async function getLeadsByStatus(status: LeadStatus): Promise<Lead[]> {
  const wanted = status.toLowerCase();
  return (await getLeads()).filter(
    (lead) => lead.status.toLowerCase() === wanted,
  );
}
