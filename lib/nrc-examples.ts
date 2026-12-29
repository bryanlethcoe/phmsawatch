import { cachedDataJson } from "@/lib/data-json";

/**
 * NRC report numbers for PHMSA incidents, used only while nrc_report_numbers is null.
 * The first number is NRC_RPT_NUM. Later numbers are ADDITIONAL_NRC_REPORT_NUMBERS.
 * HL-20260243 is 1473931 plus 1474066, the 48-hour update. An imported array replaces this.
 */
const numbersByIncident = cachedDataJson<{ numbers?: Record<string, string[]> }, Record<string, string[]>>(
  "phmsa-nrc-numbers.json",
  (parsed) => parsed.numbers ?? {},
);

export function exampleNrcNumbers(caseOrReportId: string): string[] {
  return numbersByIncident()[caseOrReportId] ?? [];
}

export function displayedNrcNumbers(record: {
  record_type: string;
  case_or_report_id: string;
  nrc_report_numbers?: string[] | null;
}): string[] {
  if (record.record_type !== "incident") return [];
  if (record.nrc_report_numbers != null) return record.nrc_report_numbers;
  return exampleNrcNumbers(record.case_or_report_id);
}

export function examplePhmsaIds(seqnos: string): string[] {
  const ids: string[] = [];
  for (const [id, numbers] of Object.entries(numbersByIncident())) {
    if (numbers.includes(seqnos)) ids.push(id);
  }
  return ids;
}
