import { collapseWhitespace, stripZeroWidth } from "@/lib/text-normalize";

/**
 * Canonical enforcement PDF display labels. Variants that differ only by case,
 * spacing, or punctuation map here. Filenames and URLs are never rewritten.
 */
const CANONICAL_PDF_LABELS = [
  "Final Order",
  "CPF 120055002H",
  "Decision on Petition for Reconsideration",
  "Operator Response to Notice Letter",
  "Operator Response",
  "Operator Response to Notice",
  "Notice Letter",
  "Operator Response and Request for Hearing",
  "Operators Response",
  "Warning Letter",
  "NOPV PCP PCO",
  "NOPV PCP",
  "Consent Agreement",
  "Consent Order",
  "NOPV PCO",
  "Operator Post-Hearing Brief",
  "Operator Response to Notice and Request for Hearing",
  "Notice of Amendment",
  "Operator Response to Notice and Request for Time Extension",
  "Operator Pre-Hearing Submission",
  "Closure Letter",
  "Notice of Proposed Safety Order",
  "Operator Response Request for Hearing",
  "Operator Post-Hearing Submission",
  "PCP PCO (AMENDED)",
  "Operator Response to Notice (REVISED)",
  "Corrective Action Order (AMENDED)",
  "Notice of Amendment (Amended)",
  "Decision on Petition",
  "Petition for Reconsideration",
  "NOPV letter",
  "NOA letter",
  "Operator Response to NOA",
  "NOPV PCO letter",
  "Operator Response to NOPSO",
  "Operator Response and Request for Time Extension",
  "Operator Response to Notice and Request for Hearing and Request for Case Documents",
  "Operators Response To Notice",
  "CPF NO 3 2005 5030",
  "Operator Response to Warning Letter",
  "Operator Response to NOA and Request for Time Extension",
  "Operator Response to NOPV",
  "Request For Hearing",
  "Operator Response to NOPV PCP",
  "Decision on Reconsideration",
  "NOPV PCO (Revised)",
  "Operator Response to Notice (REDACTED)",
  "CPF NO 4 2005 1012",
  "CPF NO 4 2005 5045",
  "Amended Final Order",
  "Order Directing Amendment",
  "Final Oder",
  "Operator Response and Hearing Request",
  "operator response to notice CONFIDENTIAL MATERIAL REMOVED",
  "Warning",
  "response to NOPV",
  "Response to NOA",
  "Response to NOPV PCO",
  "Response to NOPV PCP PCO",
  "Amended NOPV PCP PCO",
  "Operator Petition for Reconsideration",
  "PCP (AMENDED)",
  "Closure Letter (REVISED)",
  "Operator Response to Notice (AMENDED)",
  "Corrective Action Order",
  "Withdrawal of Notice Letter",
  "Operator Request for Hearing",
  "Operator Response and Request for Extension",
  "Operator Response to Final Order",
  "Revised NOA",
  "PHC Consent Agreement And Order",
  "Region Withdrawal of Notice Letter",
  "Operator Response to Notice (Part 1)",
] as const;

function pdfLabelFingerprint(label: string): string {
  return stripZeroWidth(label)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

const CANONICAL_BY_FINGERPRINT = new Map<string, string>(
  CANONICAL_PDF_LABELS.map((label) => [pdfLabelFingerprint(label), label]),
);

/** Display label only. Does not change a PDF URL or filename. */
export function standardizePdfDisplayLabel(label: string): string {
  const cleaned = collapseWhitespace(stripZeroWidth(label));
  if (!cleaned) return "";
  return CANONICAL_BY_FINGERPRINT.get(pdfLabelFingerprint(cleaned)) ?? cleaned;
}
