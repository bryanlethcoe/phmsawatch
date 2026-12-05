import { isPartOnlyCitation, normalizeCfrSection } from "@/lib/cfr";

const ECFR_TITLE = "https://www.ecfr.gov/current/title-49";

/**
 * Short labels for the Trends most-cited chart, in the style of a section
 * heading plus the paragraph subject. Keyed by the normalized citation.
 * §195.402(a) is the owner's example: "Procedure Manual - General".
 */
export const CFR_TREND_LABELS: Record<string, string> = {
  "195.402(a)": "Procedure Manual - General",
  "192.605(a)": "O&M Manual - General",
  "195.402(c)(3)": "Procedure Manual - O&M Requirements",
  "195.428(a)": "Overpressure Device Inspection",
  "195.505(b)": "OQ - Evaluation",
  "195.432(b)": "Breakout Tank Inspection",
  "195.452(f)(1)": "IM - Segment Identification",
  "195.412(a)": "Pipeline Patrol",
  "195.420(b)": "Valve Inspection",
  "195.402(c)(13)": "Procedure Manual - Work Review",
  "192.605(b)(1)": "O&M Manual - Code Compliance",
  "192.805(b)": "OQ - Evaluation",
  "195.589(c)": "Corrosion Control Records",
  "195.452(f)(3)": "IM - Risk Analysis",
  "195.583(a)": "Atmospheric Corrosion Inspection",
};

/** Label for a normalized citation, or null when this chart has no summary for it. */
export function cfrTrendLabel(section: string): string | null {
  const clean = normalizeCfrSection(section);
  if (!clean) return null;
  return CFR_TREND_LABELS[clean] ?? null;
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
