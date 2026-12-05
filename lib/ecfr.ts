import rawCfrLabels from "@/data/cfr-labels.json";
import { isPartOnlyCitation, normalizeCfrSection } from "@/lib/cfr";

const ECFR_TITLE = "https://www.ecfr.gov/current/title-49";

/**
 * Short subjects keyed by the normalized citation, such as
 * `195.402(a)` → `Procedure Manual - General`.
 */
export type CfrSummaryCatalog = Readonly<Record<string, string>>;

/**
 * Owner labels in `data/cfr-labels.json`. Trends and the /cfr tables both
 * read this catalog through `cfrSectionSummary`.
 */
export const bundledCfrSummaries: CfrSummaryCatalog = rawCfrLabels;

/** Unique keys the loader sees after JSON parse. */
export const cfrLabelCount = Object.keys(bundledCfrSummaries).length;

/**
 * Subject line for a citation. `catalog` defaults to `data/cfr-labels.json`.
 * Returns null when the section has no label, including a blank entry.
 */
export function cfrSectionSummary(section: string, catalog: CfrSummaryCatalog = bundledCfrSummaries): string | null {
  const clean = normalizeCfrSection(section);
  if (!clean) return null;
  const source = catalog ?? bundledCfrSummaries;
  const label = source[clean];
  if (typeof label !== "string") return null;
  const trimmed = label.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Trends name for the same lookup. */
export function cfrTrendLabel(section: string, catalog?: CfrSummaryCatalog): string | null {
  return cfrSectionSummary(section, catalog);
}

/**
 * eCFR page for a stored citation.
 * Sections use the paragraph anchor eCFR publishes, such as #p-195.402(c)(3).
 * Part-only tokens go to the part page. Other tokens, including 49 U.S.C., do not.
 */
export function ecfrUrl(section: string): string | null {
  const clean = normalizeCfrSection(section);
  if (!clean) return null;
  if (isPartOnlyCitation(clean)) {
    const part = clean.match(/(\d+)/)?.[1];
    if (!part) return null;
    const number = Number(part);
    if (number === 40) return `${ECFR_TITLE}/subtitle-A/part-40`;
    if (number >= 190 && number <= 199) {
      return `${ECFR_TITLE}/subtitle-B/chapter-I/subchapter-D/part-${part}`;
    }
    return null;
  }
  const match = clean.match(/^(\d+\.\d+)(\(.*\))?$/);
  if (!match) return null;
  const base = match[1];
  const paragraphs = match[2] ?? "";
  const page = `${ECFR_TITLE}/section-${base}`;
  if (!paragraphs) return page;
  // encodeURI leaves the parentheses eCFR uses in fragment ids, and encodes spaces.
  return `${page}#${encodeURI(`p-${base}${paragraphs}`)}`;
}

/** Visible link text, or null when there is no eCFR page for this token. */
export function ecfrLinkLabel(section: string): string | null {
  if (!ecfrUrl(section)) return null;
  const clean = normalizeCfrSection(section);
  if (!clean) return null;
  if (isPartOnlyCitation(clean)) {
    const part = clean.match(/(\d+)/)?.[1] ?? clean;
    return `Read 49 CFR Part ${part} on eCFR`;
  }
  return `Read 49 CFR ${clean} on eCFR`;
}
