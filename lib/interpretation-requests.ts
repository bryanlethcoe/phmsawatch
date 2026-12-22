import rawRequests from "@/data/interpretation-requests.json";
import { catalogRecord, catalogRequireHttpsUrl, catalogRequireString } from "@/lib/catalog";
import { isInterpretationSlug } from "@/lib/interpretations";

export type InterpretationRequestStatus = "extracted" | "scan" | "not_in_published_file" | "unchecked";

export type InterpretationRequest = {
  ref_id: string;
  status: InterpretationRequestStatus;
  text: string | null;
  note: string;
  source_url: string;
  source_label: string;
  pdf_url: string;
};

export type InterpretationRequestCatalog = {
  checked_as_of: string;
  catalog_letters: number;
  counts: {
    with_letter: number;
    without_letter: number;
    unchecked: number;
    scan_without_text: number;
  };
  letters: Record<string, InterpretationRequest>;
};

const LABEL = "Interpretation request";
const STATUSES = new Set<InterpretationRequestStatus>([
  "extracted",
  "scan",
  "not_in_published_file",
  "unchecked",
]);

export const interpretationRequests: InterpretationRequestCatalog = loadInterpretationRequests(rawRequests);

export function interpretationRequestBySlug(slug: string): InterpretationRequest | undefined {
  if (!isInterpretationSlug(slug)) return undefined;
  return interpretationRequests.letters[slug];
}

export function loadInterpretationRequests(value: unknown): InterpretationRequestCatalog {
  const row = catalogRecord(value, LABEL);
  const lettersRaw = catalogRecord(row.letters, `${LABEL} letters`);
  const letters: Record<string, InterpretationRequest> = {};
  for (const [slug, item] of Object.entries(lettersRaw)) {
    if (!isInterpretationSlug(slug)) throw new Error(`Interpretation request has a bad slug ${slug}.`);
    letters[slug] = parseRequest(item, slug);
  }
  const counts = catalogRecord(row.counts, `${LABEL} counts`);
  return {
    checked_as_of: catalogRequireString(row, "checked_as_of", LABEL),
    catalog_letters: requireCount(row, "catalog_letters"),
    counts: {
      with_letter: requireCount(counts, "with_letter"),
      without_letter: requireCount(counts, "without_letter"),
      unchecked: requireCount(counts, "unchecked"),
      scan_without_text: requireCount(counts, "scan_without_text"),
    },
    letters,
  };
}

function parseRequest(value: unknown, slug: string): InterpretationRequest {
  const row = catalogRecord(value, `${LABEL} ${slug}`);
  const status = catalogRequireString(row, "status", LABEL);
  if (!STATUSES.has(status as InterpretationRequestStatus)) {
    throw new Error(`Interpretation request ${slug} has an invalid status.`);
  }
  const text = optionalText(row, "text");
  if (status === "extracted" && !text) {
    throw new Error(`Interpretation request ${slug} is missing extracted letter text.`);
  }
  if (status !== "extracted" && text) {
    throw new Error(`Interpretation request ${slug} includes letter text without an extracted status.`);
  }
  return {
    ref_id: catalogRequireString(row, "ref_id", LABEL),
    status: status as InterpretationRequestStatus,
    text,
    note: catalogRequireString(row, "note", LABEL),
    source_url: catalogRequireHttpsUrl(row, "source_url", LABEL),
    source_label: catalogRequireString(row, "source_label", LABEL),
    pdf_url: catalogRequireHttpsUrl(row, "pdf_url", LABEL),
  };
}

function optionalText(row: Record<string, unknown>, key: string): string | null {
  if (!(key in row) || row[key] == null) return null;
  const value = row[key];
  if (typeof value !== "string") throw new Error(`Interpretation request has an invalid ${key}.`);
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function requireCount(row: Record<string, unknown>, key: string): number {
  const value = row[key];
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new Error(`Interpretation request catalog has an invalid ${key}.`);
  }
  return value;
}
