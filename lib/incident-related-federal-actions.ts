import { cachedDataJson } from "@/lib/data-json";
import { formatDate } from "@/lib/format";

export type FederalActionKind = "doj_epa_cwa_settlement" | "epa_cwa_cleanup_order";
export type FederalActionListing = "incident_linked" | "operator_or_pre_archive";

export interface FederalActionOperator {
  name: string;
  opid: string;
}

export interface FederalActionIncident {
  incident_id: string;
  incident_date: string;
  case_ids: string[];
}

export interface FederalSettlement {
  id: string;
  listing: FederalActionListing;
  kind: FederalActionKind;
  label: string;
  agencies: string;
  source_label: string;
  source_url: string;
  source_date: string;
  title: string;
  civil_penalty_as_reported: string | null;
  civil_penalty_statute: string;
  penalty_source: "DOJ" | "EPA";
  proposed?: boolean;
  status_note: string | null;
  docket: string | null;
  court: string | null;
  lodged_date: string | null;
  entered_date: string | null;
  entry_source_label: string | null;
  entry_source_url: string | null;
  entered_decree_url: string | null;
  federal_register_url: string | null;
  decree_terms: string | null;
  note: string;
  multi_incident_note?: string | null;
  operators: FederalActionOperator[];
  incidents: FederalActionIncident[];
  case_ids: string[];
}

export interface IncidentRelatedFederalAction {
  settlement_id: string;
  listing: FederalActionListing;
  incident_id: string;
  incident_date: string;
  case_ids: string[];
  kind: FederalActionKind;
  label: string;
  agencies: string;
  source_label: string;
  source_url: string;
  source_date: string;
  title: string;
  civil_penalty_as_reported: string | null;
  civil_penalty_statute: string;
  penalty_source: "DOJ" | "EPA";
  proposed: boolean;
  status_note: string | null;
  docket: string | null;
  court: string | null;
  lodged_date: string | null;
  entered_date: string | null;
  entry_source_label: string | null;
  entry_source_url: string | null;
  entered_decree_url: string | null;
  federal_register_url: string | null;
  decree_terms: string | null;
  note: string;
  multi_incident_note: string | null;
  operators: FederalActionOperator[];
  related_incident_ids: string[];
}

interface IncidentRelatedFederalActionFile {
  meta?: {
    note?: string;
    source?: string;
  };
  settlements?: FederalSettlement[];
  actions?: IncidentRelatedFederalAction[];
}

function flattenSettlement(settlement: FederalSettlement): IncidentRelatedFederalAction[] {
  if (settlement.incidents.length === 0) {
    return [
      flattenRow(settlement, {
        incident_id: "",
        incident_date: "",
        case_ids: settlement.case_ids,
      }),
    ];
  }
  return settlement.incidents.map((incident) =>
    flattenRow(settlement, {
      incident_id: incident.incident_id,
      incident_date: incident.incident_date,
      case_ids: incident.case_ids,
    }),
  );
}

function flattenRow(
  settlement: FederalSettlement,
  incident: { incident_id: string; incident_date: string; case_ids: string[] },
): IncidentRelatedFederalAction {
  return {
    settlement_id: settlement.id,
    listing: settlement.listing,
    incident_id: incident.incident_id,
    incident_date: incident.incident_date,
    case_ids: incident.case_ids,
    kind: settlement.kind,
    label: settlement.label,
    agencies: settlement.agencies,
    source_label: settlement.source_label,
    source_url: settlement.source_url,
    source_date: settlement.source_date,
    title: settlement.title,
    civil_penalty_as_reported: settlement.civil_penalty_as_reported,
    civil_penalty_statute: settlement.civil_penalty_statute,
    penalty_source: settlement.penalty_source,
    proposed: settlement.proposed === true,
    status_note: settlement.status_note,
    docket: settlement.docket,
    court: settlement.court,
    lodged_date: settlement.lodged_date,
    entered_date: settlement.entered_date,
    entry_source_label: settlement.entry_source_label,
    entry_source_url: settlement.entry_source_url,
    entered_decree_url: settlement.entered_decree_url,
    federal_register_url: settlement.federal_register_url,
    decree_terms: settlement.decree_terms,
    note: settlement.note,
    multi_incident_note: settlement.multi_incident_note ?? null,
    operators: settlement.operators,
    related_incident_ids: settlement.incidents.map((item) => item.incident_id),
  };
}

const loadFile = cachedDataJson<IncidentRelatedFederalActionFile, IncidentRelatedFederalActionFile>(
  "incident-related-federal-actions.json",
  (parsed) => parsed,
);

function loadSettlements(): FederalSettlement[] {
  return loadFile().settlements ?? [];
}

function loadActions(): IncidentRelatedFederalAction[] {
  const file = loadFile();
  if (file.settlements && file.settlements.length > 0) {
    return file.settlements.flatMap(flattenSettlement);
  }
  return file.actions ?? [];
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
    (action) =>
      action.incident_id === incidentId && relatedFederalActionMatchesIncident(action, incidentDate),
  );
}

export function relatedFederalActionsForCase(
  cpf: string,
  relatedIncidentIds: readonly string[] = [],
): IncidentRelatedFederalAction[] {
  return loadActions().filter((action) => {
    if (!action.case_ids.includes(cpf)) return false;
    if (!action.incident_id) return true;
    if (relatedIncidentIds.length === 0) return false;
    return relatedIncidentIds.includes(action.incident_id);
  });
}

export function relatedFederalSettlementsForOperator(opid: string): FederalSettlement[] {
  return loadSettlements().filter((settlement) => settlement.operators.some((operator) => operator.opid === opid));
}

export function allRelatedFederalActions(): IncidentRelatedFederalAction[] {
  return loadActions().filter((action) => action.incident_id);
}

export function allFederalSettlements(): FederalSettlement[] {
  return loadSettlements();
}

export function incidentLinkedFederalSettlements(): FederalSettlement[] {
  return loadSettlements().filter((settlement) => settlement.listing === "incident_linked");
}

export function historicalFederalSettlements(): FederalSettlement[] {
  return loadSettlements().filter((settlement) => settlement.listing === "operator_or_pre_archive");
}

export function relatedFederalActionPenaltyLine(action: {
  kind?: FederalActionKind;
  civil_penalty_as_reported: string | null;
  civil_penalty_statute: string;
  penalty_source?: "DOJ" | "EPA";
}): string {
  if (action.kind === "epa_cwa_cleanup_order" || !action.civil_penalty_as_reported) {
    return "Cleanup order under Clean Water Act section 311(c); EPA did not report a civil penalty";
  }
  if (action.penalty_source === "EPA") {
    return `${action.civil_penalty_as_reported} as EPA reported it`;
  }
  return `${action.civil_penalty_as_reported} ${action.civil_penalty_statute} civil penalty as DOJ reported it`;
}

export function relatedFederalActionStatusLine(action: {
  kind?: FederalActionKind;
  proposed?: boolean;
  entered_date: string | null;
  lodged_date: string | null;
  status_note?: string | null;
  source_date?: string;
}): string {
  if (action.kind === "epa_cwa_cleanup_order") {
    return action.status_note ?? `Cleanup order issued ${action.source_date ?? ""}`.trim();
  }
  if (action.entered_date) {
    return `Consent decree entered ${action.entered_date}`;
  }
  if (action.proposed && action.source_date) {
    return `Proposed settlement announced ${action.source_date}`;
  }
  if (action.lodged_date) {
    return `proposed consent decree lodged ${action.lodged_date}`;
  }
  return action.status_note ?? "";
}

export function relatedFederalActionTimelineDate(action: IncidentRelatedFederalAction): string {
  return action.entered_date ?? action.lodged_date ?? action.source_date;
}

export function relatedFederalActionTimelineDetail(action: IncidentRelatedFederalAction): string {
  return [
    action.kind === "epa_cwa_cleanup_order"
      ? "Separate EPA Clean Water Act cleanup order, not PHMSA enforcement"
      : "Separate EPA/DOJ Clean Water Act action, not PHMSA enforcement",
    "Non-PHMSA source",
    relatedFederalActionPenaltyLine(action),
    action.proposed ? "proposed settlement" : null,
    action.entered_date
      ? `entered ${formatDate(action.entered_date)}`
      : action.lodged_date
        ? `proposed consent decree lodged ${formatDate(action.lodged_date)}`
        : relatedFederalActionStatusLine(action),
    action.entry_source_label,
    action.multi_incident_note,
  ]
    .filter(Boolean)
    .join(" · ");
}
