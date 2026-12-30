import { z } from "zod";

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

export const statusSchema = z.enum(LEAD_STATUSES, {
  error: `status must be one of: ${LEAD_STATUSES.join(", ")}`,
});

export const emailSchema = z
  .string({ error: "email must be a full email address, e.g. jane@example.com" })
  .trim()
  .check(
    z.email({
      error: "email must be a full email address, e.g. jane@example.com",
    }),
  );

/** Returns the first lead with this email, ignoring case and outer whitespace. */
export function findByEmail(
  leads: readonly Lead[],
  email: string,
): Lead | undefined {
  const wanted = email.trim().toLowerCase();
  return leads.find((lead) => lead.email.trim().toLowerCase() === wanted);
}

/** Returns the leads at this status in their original order, ignoring case in the sheet. */
export function byStatus(leads: readonly Lead[], status: LeadStatus): Lead[] {
  const wanted = status.toLowerCase();
  return leads.filter((lead) => lead.status.trim().toLowerCase() === wanted);
}
