import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { RelatedIncidentReport } from "@/lib/incident-links";
import { verifiedMissingLinksForCase } from "@/lib/verified-missing-incident-links";

export interface EnforcementLinkFile {
  meta: {
    source?: string;
    cases?: number;
    refs?: number;
  };
  links: Record<string, RelatedIncidentReport[]>;
}

let cached: EnforcementLinkFile | null = null;

/** Links parsed from the public enforcement export. Used until a case row stores its own list. */
export function loadEnforcementLinks(): EnforcementLinkFile {
  if (cached) return cached;
  const filePath = path.join(process.cwd(), "data", "enforcement-incident-links.json");
  if (!existsSync(filePath)) {
    cached = { meta: {}, links: {} };
    return cached;
  }
  cached = JSON.parse(readFileSync(filePath, "utf8")) as EnforcementLinkFile;
  return cached;
}

export function bundledLinksFor(cpf: string): RelatedIncidentReport[] {
  return loadEnforcementLinks().links[cpf] ?? [];
}

export function bundledCaseIds(): string[] {
  return Object.keys(loadEnforcementLinks().links);
}

export function bundledIncidentIds(): string[] {
  const ids = new Set<string>();
  for (const refs of Object.values(loadEnforcementLinks().links)) {
    for (const ref of refs) ids.add(ref.report_id);
  }
  return [...ids];
}

export function displayedRelatedReports(record: {
  record_type: string;
  case_or_report_id: string;
  related_incident_reports?: RelatedIncidentReport[] | null;
}): RelatedIncidentReport[] {
  if (record.record_type !== "enforcement") return [];
  if (record.related_incident_reports != null) return record.related_incident_reports;
  return bundledLinksFor(record.case_or_report_id);
}

export function recordParticipatesInLink(
  record: {
    record_type: string;
    case_or_report_id: string;
    related_incident_reports?: RelatedIncidentReport[] | null;
  },
  citedIncidentIds: Set<string>,
): boolean {
  if (record.record_type === "enforcement") {
    return displayedRelatedReports(record).length > 0 || verifiedMissingLinksForCase(record.case_or_report_id) != null;
  }
  if (record.record_type === "incident") return citedIncidentIds.has(record.case_or_report_id);
  return false;
}
