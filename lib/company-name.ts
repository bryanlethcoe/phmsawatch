import { decodeHtmlEntities, stripZeroWidth } from "@/lib/text-normalize";

/**
 * Company-name key for matching an NRC responsible company to one PHMSA operator.
 * Exact key equality only. A blank, generic, or very short name does not match.
 * Suffixes that are legal-entity boilerplate are removed; the remaining words are not fuzzy-matched.
 */

const SUFFIXES = new Set([
  "INC",
  "INCORPORATED",
  "LLC",
  "LLP",
  "LP",
  "CORP",
  "CORPORATION",
  "CO",
  "COMPANY",
  "LTD",
  "LIMITED",
  "PLC",
  "PLLC",
]);

const GENERIC = new Set([
  "UNKNOWN",
  "UNK",
  "NONE",
  "NA",
  "N A",
  "NOT PROVIDED",
  "NOT AVAILABLE",
  "NOT APPLICABLE",
  "SAME",
  "ANONYMOUS",
  "PRIVATE",
  "PRIVATE CITIZEN",
  "CITIZEN",
  "HOMEOWNER",
  "PUBLIC",
  "VARIOUS",
  "MULTIPLE",
  "RESPONSIBLE PARTY",
  "UNKNOWN COMPANY",
  "SEE DESCRIPTION",
  "SEE NARRATIVE",
  "CONFIDENTIAL",
  "UNIDENTIFIED",
  "NONE GIVEN",
  "NOT GIVEN",
  "NOT KNOWN",
  "NOT REPORTED",
]);

export function companyKey(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = stripZeroWidth(decodeHtmlEntities(raw))
    .toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
  if (!cleaned) return null;
  let tokens = cleaned.split(/\s+/);
  if (tokens[0] === "THE") tokens = tokens.slice(1);
  while (tokens.length > 1 && SUFFIXES.has(tokens[tokens.length - 1] ?? "")) {
    tokens.pop();
  }
  const key = tokens.join(" ");
  if (key.length < 4) return null;
  if (GENERIC.has(key)) return null;
  if (tokens.length === 1 && SUFFIXES.has(tokens[0] ?? "")) return null;
  return key;
}
