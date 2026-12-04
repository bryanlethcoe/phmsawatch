/**
 * A few 2026 PHMSA filings whose NRC_RPT_NUM is in the CY26 oil-and-gas subset.
 * Used only when the incident row has not been reimported with NRC fields yet
 * (the column is still null). An imported empty array is left alone.
 * Checked against the live record pages and the CY26 descriptions:
 * Williams / Cadiz OH, Northern Natural Gas / MN, West Texas Gas / Cactus TX,
 * Enterprise Crude / Texas City TX, Rosefield / Gulf crude release.
 */
export const NRC_LINK_EXAMPLES: Record<string, string[]> = {
  "GT-20260004": ["1451819"],
  "GT-20260012": ["1452887"],
  "GD-20260024": ["1451817"],
  "HL-20260024": ["1452744"],
  "HL-20260022": ["1452098"],
};

export function exampleNrcNumbers(caseOrReportId: string): string[] {
  return NRC_LINK_EXAMPLES[caseOrReportId] ?? [];
}

export function displayedNrcNumbers(record: { record_type: string; case_or_report_id: string; nrc_report_numbers?: string[] | null }): string[] {
  if (record.record_type !== "incident") return [];
  if (record.nrc_report_numbers != null) return record.nrc_report_numbers;
  return exampleNrcNumbers(record.case_or_report_id);
}

export function examplePhmsaIds(seqnos: string): string[] {
  const ids: string[] = [];
  for (const [id, numbers] of Object.entries(NRC_LINK_EXAMPLES)) {
    if (numbers.includes(seqnos)) ids.push(id);
  }
  return ids;
}
