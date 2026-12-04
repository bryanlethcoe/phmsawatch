import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * NRC report numbers for PHMSA incidents, used only while nrc_report_numbers is null.
 * The first number is NRC_RPT_NUM. Later numbers are ADDITIONAL_NRC_REPORT_NUMBERS.
 * HL-20260243 is 1473931 plus 1474066, the 48-hour update. An imported array replaces this.
 */
let cached: Record<string, string[]> | null = null;

function numbersByIncident(): Record<string, string[]> {
  if (cached) return cached;
  const filePath = path.join(process.cwd(), "data", "phmsa-nrc-numbers.json");
  const parsed = JSON.parse(readFileSync(filePath, "utf8")) as { numbers?: Record<string, string[]> };
  cached = parsed.numbers ?? {};
  return cached;
}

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
