import rawPending from "@/data/pending-interpretations.json";
import { catalogRecord, catalogRequireString, catalogStringList } from "@/lib/catalog";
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

const PENDING = "Pending interpretation";
const PENDING_REVIEW = "Pending interpretation review";

export const pendingInterpretationReview: PendingInterpretationReview = loadPendingInterpretations(rawPending);

function loadPendingInterpretations(value: unknown): PendingInterpretationReview {
  const row = catalogRecord(value, PENDING_REVIEW);
  const sourceUrl = catalogRequireString(row, "source_url", PENDING);
  if (sourceUrl !== PENDING_INTERPRETATIONS_URL) {
    throw new Error("Pending interpretation review has an unexpected source URL.");
  }
  return {
    source_url: sourceUrl,
    source_page_last_updated: catalogRequireString(row, "source_page_last_updated", PENDING),
    checked_as_of: catalogRequireString(row, "checked_as_of", PENDING),
    open_for_public_comment: pendingList(row.open_for_public_comment, "open_for_public_comment"),
    comment_period_closed: pendingList(row.comment_period_closed, "comment_period_closed"),
  };
}

function pendingList(value: unknown, key: string): PendingInterpretation[] {
  if (!Array.isArray(value)) throw new Error(`Pending interpretation review is missing ${key}.`);
  return value.map((item, index) => parsePending(item, index, key));
}

function parsePending(value: unknown, index: number, key: string): PendingInterpretation {
  const row = catalogRecord(value, `${PENDING} ${key}`, index);
  return {
    ref_id: catalogRequireString(row, "ref_id", PENDING),
    company: catalogRequireString(row, "company", PENDING),
    request_url: requireUrl(row, "request_url"),
    code_section: catalogRequireString(row, "code_section", PENDING),
    date_posted: catalogRequireString(row, "date_posted", PENDING),
    comments_closed: catalogRequireString(row, "comments_closed", PENDING),
    cfr_sections: catalogStringList(row, "cfr_sections", PENDING),
    request_pdf_url: requireUrl(row, "request_pdf_url"),
  };
}

function requireUrl(row: Record<string, unknown>, key: string): string {
  const value = catalogRequireString(row, key, PENDING);
  const url = new URL(value);
  if (url.protocol !== "https:") throw new Error(`Pending interpretation ${key} is not https.`);
  return value;
}
