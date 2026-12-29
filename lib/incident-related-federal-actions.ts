import { readFileSync } from "node:fs";
import path from "node:path";
import { formatDate } from "@/lib/format";

export interface IncidentRelatedFederalAction {
  incident_id: string;
  incident_date: string;
  case_ids: string[];
  kind: "doj_epa_cwa_settlement";
  label: string;
  agencies: string;
  source_label: string;
  source_url: string;
  source_date: string;
  title: string;
  civil_penalty_as_reported: string;
  civil_penalty_statute: string;
  docket: string;
  court: string;
  lodged_date: string;
  entered_date: string | null;
  entry_source_label: string | null;
  entry_source_url: string | null;
  entered_decree_url: string | null;
  federal_register_url: string | null;
  decree_terms: string;
  note: string;
}

interface IncidentRelatedFederalActionFile {
  meta?: {
    note?: string;
    actions?: number;
  };
  actions: IncidentRelatedFederalAction[];
}

let cached: IncidentRelatedFederalAction[] | null = null;

function loadActions(): IncidentRelatedFederalAction[] {
  if (cached) return cached;
  const filePath = path.join(process.cwd(), "data", "incident-related-federal-actions.json");
  const parsed = JSON.parse(readFileSync(filePath, "utf8")) as IncidentRelatedFederalActionFile;
  cached = parsed.actions ?? [];
  return cached;
}

function dateOnly(value: string | null | undefined): string | null {
  if (!value) return null;
  const iso = value.match(/^(\d{4}-\d{2}-\d{2})/);
  return iso?.[1] ?? null;
}

/** Keep a stored action only when the incident filing date matches the verified spill date. */
export function relatedFederalActionMatchesIncident(
  action: IncidentRelatedFederalAction,
  incidentDate: string | null | undefined,
): boolean {
  const stored = dateOnly(incidentDate);
  if (!stored) return true;
  return stored === action.incident_date;
}

export function relatedFederalActionsForIncident(
  incidentId: string,
  incidentDate?: string | null,
): IncidentRelatedFederalAction[] {
  return loadActions().filter(
    (action) => action.incident_id === incidentId && relatedFederalActionMatchesIncident(action, incidentDate),
  );
}

export function relatedFederalActionsForCase(
  cpf: string,
  relatedIncidentIds: readonly string[] = [],
): IncidentRelatedFederalAction[] {
  return loadActions().filter((action) => {
    if (!action.case_ids.includes(cpf)) return false;
    if (relatedIncidentIds.length === 0) return false;
    return relatedIncidentIds.includes(action.incident_id);
  });
}

export function allRelatedFederalActions(): IncidentRelatedFederalAction[] {
  return loadActions();
}

export function relatedFederalActionPenaltyLine(action: IncidentRelatedFederalAction): string {
  return `${action.civil_penalty_as_reported} ${action.civil_penalty_statute} civil penalty as DOJ reported it`;
}

export function relatedFederalActionStatusLine(action: IncidentRelatedFederalAction): string {
  if (action.entered_date) {
    return `Consent decree entered ${action.entered_date}`;
  }
  return `proposed consent decree lodged ${action.lodged_date}`;
}

export function relatedFederalActionTimelineDate(action: IncidentRelatedFederalAction): string {
  return action.entered_date ?? action.lodged_date ?? action.source_date;
}

export function relatedFederalActionTimelineDetail(action: IncidentRelatedFederalAction): string {
  return [
    "Separate EPA/DOJ Clean Water Act action, not PHMSA enforcement",
    "Non-PHMSA source",
    relatedFederalActionPenaltyLine(action),
    action.entered_date
      ? `entered ${formatDate(action.entered_date)}`
      : `proposed consent decree lodged ${formatDate(action.lodged_date)}`,
    action.entry_source_label,
  ]
    .filter(Boolean)
    .join(" · ");
}
