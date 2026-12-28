import { cache } from "react";
import { getRecord } from "@/lib/data";
import { canQueryDatabase, ensureSchemaOnce, markDatabaseDown, query } from "@/lib/db";
import { remember } from "@/lib/public-cache";
import { displayedRelatedReports, loadEnforcementLinks } from "@/lib/enforcement-link-data";
import { parseRelatedIncidentReports, type RelatedIncidentReport } from "@/lib/incident-links";
import { verifiedCasesForIncident, verifiedMissingIncidentIds } from "@/lib/verified-missing-incident-links";
import type { PhmsaRecord } from "@/lib/types";

/** Enforcement cases that officially cite this incident id. */
export async function enforcementCasesForIncident(reportId: string): Promise<PhmsaRecord[]> {
  const fromBundle = new Set<string>();
  for (const [cpf, refs] of Object.entries(loadEnforcementLinks().links)) {
    if (refs.some((ref) => ref.report_id === reportId)) fromBundle.add(cpf);
  }
  const verified = verifiedCasesForIncident(reportId);
  const ids = new Set<string>([...fromBundle, ...verified]);
  if (canQueryDatabase()) {
    try {
      await ensureSchemaOnce();
      const rows = await query<{ case_or_report_id: string; related_incident_reports: unknown }>(
        `SELECT case_or_report_id, related_incident_reports
         FROM entries
         WHERE record_type = 'enforcement'
           AND (
             related_incident_reports @> $2::jsonb
             OR case_or_report_id = ANY($1::text[])
           )`,
        [[...fromBundle], JSON.stringify([{ report_id: reportId }])],
      );
      ids.clear();
      for (const row of rows) {
        if (row.related_incident_reports != null) {
          const refs = Array.isArray(row.related_incident_reports) ? row.related_incident_reports : [];
          if (refs.some((ref) => ref && typeof ref === "object" && "report_id" in ref && ref.report_id === reportId)) {
            ids.add(row.case_or_report_id);
          }
        } else if (fromBundle.has(row.case_or_report_id)) {
          ids.add(row.case_or_report_id);
        }
      }
      for (const cpf of verified) ids.add(cpf);
    } catch (error) {
      markDatabaseDown();
      console.error("[phmsawatch] enforcement link lookup failed", error instanceof Error ? error.message : error);
    }
  }
  const records = await Promise.all([...ids].map((id) => getRecord(id)));
  return records
    .filter((record): record is PhmsaRecord => record != null && record.record_type === "enforcement")
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.case_or_report_id.localeCompare(b.case_or_report_id));
}

export function reportsForEnforcement(record: PhmsaRecord): RelatedIncidentReport[] {
  return displayedRelatedReports(record);
}

export const linkedIncidentIdSet = cache(async (): Promise<Set<string>> => {
  if (!canQueryDatabase()) return new Set([...bundleIncidentIds(new Set()), ...verifiedMissingIncidentIds()]);
  try {
    const ids = await remember(["linked-incident-ids-v2"], loadLinkedIncidentIds);
    return new Set(ids);
  } catch (error) {
    markDatabaseDown();
    console.error("[phmsawatch] linked incident index failed", error instanceof Error ? error.message : error);
    return new Set([...bundleIncidentIds(new Set()), ...verifiedMissingIncidentIds()]);
  }
});

async function loadLinkedIncidentIds(): Promise<string[]> {
  await ensureSchemaOnce();
  const rows = await query<{ case_or_report_id: string; related_incident_reports: unknown }>(
    `SELECT case_or_report_id, related_incident_reports
     FROM entries
     WHERE record_type = 'enforcement' AND related_incident_reports IS NOT NULL`,
  );
  const ids = new Set<string>();
  const stored = new Set<string>();
  for (const row of rows) {
    stored.add(row.case_or_report_id);
    for (const ref of parseRelatedIncidentReports({ related_incident_reports: row.related_incident_reports })) {
      ids.add(ref.report_id);
    }
  }
  for (const id of bundleIncidentIds(stored)) ids.add(id);
  for (const id of verifiedMissingIncidentIds()) ids.add(id);
  return [...ids];
}

function bundleIncidentIds(storedCases: Set<string>): string[] {
  const ids: string[] = [];
  for (const [cpf, refs] of Object.entries(loadEnforcementLinks().links)) {
    if (storedCases.has(cpf)) continue;
    for (const ref of refs) ids.push(ref.report_id);
  }
  return ids;
}
