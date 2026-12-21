import rawPending from "@/data/pending-interpretations.json";
import { PENDING_INTERPRETATIONS_URL } from "@/lib/interpretations";

export type PendingInterpretation = {
  ref_id: string;
  company: string;
  request_url: string;
  code_section: string;
  date_posted: string;
  comments_closed: string;
  cfr_sections: string[];
  request_pdf_url: string;
};

export type PendingInterpretationReview = {
  source_url: string;
  source_page_last_updated: string;
  checked_as_of: string;
  open_for_public_comment: PendingInterpretation[];
  comment_period_closed: PendingInterpretation[];
};

export const pendingInterpretationReview: PendingInterpretationReview = loadPendingInterpretations(rawPending);

function loadPendingInterpretations(value: unknown): PendingInterpretationReview {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Pending interpretation review is not an object.");
  }
  const row = value as Record<string, unknown>;
  const sourceUrl = requireString(row, "source_url");
  if (sourceUrl !== PENDING_INTERPRETATIONS_URL) {
    throw new Error("Pending interpretation review has an unexpected source URL.");
  }
  return {
    source_url: sourceUrl,
    source_page_last_updated: requireString(row, "source_page_last_updated"),
    checked_as_of: requireString(row, "checked_as_of"),
    open_for_public_comment: pendingList(row.open_for_public_comment, "open_for_public_comment"),
    comment_period_closed: pendingList(row.comment_period_closed, "comment_period_closed"),
  };
}

function pendingList(value: unknown, key: string): PendingInterpretation[] {
  if (!Array.isArray(value)) throw new Error(`Pending interpretation review is missing ${key}.`);
  return value.map((item, index) => parsePending(item, index, key));
}

function parsePending(value: unknown, index: number, key: string): PendingInterpretation {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`Pending interpretation ${key} ${index} is not an object.`);
  }
  const row = value as Record<string, unknown>;
  return {
    ref_id: requireString(row, "ref_id"),
    company: requireString(row, "company"),
    request_url: requireUrl(row, "request_url"),
    code_section: requireString(row, "code_section"),
    date_posted: requireString(row, "date_posted"),
    comments_closed: requireString(row, "comments_closed"),
    cfr_sections: stringList(row, "cfr_sections"),
    request_pdf_url: requireUrl(row, "request_pdf_url"),
  };
}

function requireString(row: Record<string, unknown>, key: string): string {
  const value = row[key];
  if (typeof value !== "string" || value.trim() === "") throw new Error(`Pending interpretation is missing ${key}.`);
  return value;
}

function requireUrl(row: Record<string, unknown>, key: string): string {
  const value = requireString(row, key);
  const url = new URL(value);
  if (url.protocol !== "https:") throw new Error(`Pending interpretation ${key} is not https.`);
  return value;
}

function stringList(row: Record<string, unknown>, key: string): string[] {
  const value = row[key];
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || item.trim() === "")) {
    throw new Error(`Pending interpretation has an invalid ${key}.`);
  }
  return value;
}
