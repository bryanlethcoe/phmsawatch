import { daysBetween, isClosedCase } from "@/lib/outcomes";
import { civilPenaltyView, type DojResolution } from "@/lib/penalty";
import type { RelatedIncidentReport } from "@/lib/incident-links";
import {
  relatedFederalActionTimelineDate,
  relatedFederalActionTimelineDetail,
  relatedFederalActionsForIncident,
  type IncidentRelatedFederalAction,
} from "@/lib/incident-related-federal-actions";
import type { NrcReport, PhmsaRecord } from "@/lib/types";

export type TimelineKind = "nrc" | "incident" | "enforcement" | "outcome" | "doj" | "gap";

export type EnforcementChainStatus =
  | "complete"
  | "open_enforcement"
  | "incident_missing"
  | "nrc_number_missing"
  | "nrc_report_missing";

export interface TimelineNrc {
  seqnos: string;
  received_on: string | null;
  received_at: string | null;
  responsible_company: string | null;
  incident_type: string | null;
  city: string | null;
  state: string | null;
  loaded: boolean;
}

export interface TimelineIncident {
  report_id: string;
  loaded: boolean;
  date: string | null;
  opid: string | null;
  operator_name: string | null;
  title: string | null;
  state: string | null;
  city: string | null;
  property_damage: number | null;
  nrc_report_numbers: string[];
  system_label: string | null;
  report_number: string | null;
}

export interface TimelineCase {
  case_or_report_id: string;
  date: string | null;
  closed_date: string | null;
  latest_order_type: string | null;
  latest_order_date: string | null;
  resolution_type: string | null;
  resolution_date: string | null;
  opid: string;
  operator_name: string;
  case_type: string | null;
  status: string | null;
  title: string;
  penalty_line: string | null;
  assessed_penalty: number | null;
  link_source: "report_number" | "verified";
  doj: DojResolution | null;
}

export interface TimelineStep {
  kind: TimelineKind;
  date: string | null;
  sort: number;
  label: string;
  detail: string | null;
  href: string | null;
}

export interface TimelineEvent {
  id: string;
  href: string;
  status: EnforcementChainStatus | "nrc_incident_only" | "nrc_only" | "case_only";
  complete: boolean;
  gaps: string[];
  operator_name: string | null;
  opid: string | null;
  latest_date: string | null;
  nrc: TimelineNrc[];
  incident: TimelineIncident | null;
  cases: TimelineCase[];
  steps: TimelineStep[];
}

export interface TimelineCoverage {
  enforcementCases: number;
  linkedCases: number;
  citedIncidents: number;
  completeChains: number;
  openEnforcement: number;
  partialChains: number;
  incidentMissing: number;
  nrcNumberMissing: number;
  nrcReportMissing: number;
  nrcIncidentWithoutEnforcement: number;
  operatorsWithLinkedCases: number;
  dojLinkedCases: number;
}

export interface OperatorTimelineStats {
  opid: string;
  operator_name: string;
  linkedCases: number;
  citedIncidents: number;
  completeChains: number;
  openEnforcement: number;
  partialChains: number;
  nrcIncidentWithoutEnforcement: number;
  medianDaysNrcToIncident: number | null;
  nrcToIncidentCount: number;
  medianDaysIncidentToCase: number | null;
  incidentToCaseCount: number;
  assessed: number;
  assessedCases: number;
  propertyDamage: number;
  propertyDamageIncidents: number;
  caseTypes: { label: string; cases: number }[];
}

const STAGE: Record<TimelineKind, number> = {
  nrc: 1,
  incident: 2,
  enforcement: 3,
  outcome: 4,
  doj: 5,
  gap: 6,
};

export function timelineHref(id: string): string {
  return `/timelines/${encodeURIComponent(id)}`;
}

export function nrcTimelineHref(seqnos: string): string {
  return `/timelines/nrc/${encodeURIComponent(seqnos)}`;
}

export function operatorTimelineHref(opid: string): string {
  return `/timelines/operators/${encodeURIComponent(opid)}`;
}

export function isNrcTimelineId(value: string): boolean {
  return /^\d{6,8}$/.test(value);
}

export function classifyEnforcementChain(input: {
  incidentLoaded: boolean;
  nrcNumbers: string[];
  loadedNrcCount: number;
  cases?: Array<Pick<TimelineCase, "closed_date" | "status">>;
}): EnforcementChainStatus {
  if (!input.incidentLoaded) return "incident_missing";
  if (input.nrcNumbers.length === 0) return "nrc_number_missing";
  if (input.loadedNrcCount === 0) return "nrc_report_missing";
  if ((input.cases ?? []).some((item) => !isClosedCase(item))) return "open_enforcement";
  return "complete";
}

export function chainStatusLabel(status: TimelineEvent["status"]): string {
  switch (status) {
    case "complete":
      return "Complete chain";
    case "open_enforcement":
      return "Open enforcement";
    case "incident_missing":
      return "Incident report not in the loaded archive";
    case "nrc_number_missing":
      return "No NRC report number on the incident filing";
    case "nrc_report_missing":
      return "NRC report number stored, report not loaded";
    case "nrc_incident_only":
      return "NRC and incident linked, no citing enforcement case";
    case "nrc_only":
      return "NRC notification with no loaded PHMSA filing";
    case "case_only":
      return "Enforcement case with no stored incident link";
  }
}

/** Outcome steps use the stored closure date, then the order or resolution date, then the notice date. */
export function outcomeStepDate(item: Pick<TimelineCase, "closed_date" | "resolution_date" | "latest_order_date" | "date">): string | null {
  return item.closed_date ?? item.resolution_date ?? item.latest_order_date ?? item.date;
}

export function buildIncidentEvent(input: {
  reportId: string;
  incident: PhmsaRecord | null;
  cited?: RelatedIncidentReport | null;
  nrcNumbers: string[];
  nrcReports: Map<string, NrcReport>;
  cases: PhmsaRecord[];
  verifiedCaseIds?: string[];
  mismatchNotes?: { listed_nrc: string; verified_nrc: string; note: string }[];
  dojByCpf: Map<string, DojResolution>;
}): TimelineEvent {
  const mismatchNotes = input.mismatchNotes ?? [];
  const mismatchedListed = new Set(mismatchNotes.map((note) => note.listed_nrc));
  const nrcNumbers = [...input.nrcNumbers];
  for (const note of mismatchNotes) {
    if (!nrcNumbers.includes(note.verified_nrc)) nrcNumbers.push(note.verified_nrc);
  }
  const nrc = nrcNumbers.map((seqnos) => nrcStep(seqnos, input.nrcReports.get(seqnos) ?? null));
  const loadedNrcCount = nrc.filter((item) => item.loaded && !mismatchedListed.has(item.seqnos)).length;
  const incident = incidentStep(input.reportId, input.incident, input.cited ?? null, input.nrcNumbers);
  const verified = new Set(input.verifiedCaseIds ?? []);
  const cases = input.cases.map((record) =>
    caseStep(record, input.dojByCpf.get(record.case_or_report_id) ?? null, verified.has(record.case_or_report_id) ? "verified" : "report_number"),
  );
  const gaps = incidentGaps({
    incidentLoaded: incident.loaded,
    nrcNumbers: input.nrcNumbers,
    nrc,
    cases,
    citedId: input.reportId,
    mismatchNotes,
  });
  const status: TimelineEvent["status"] =
    cases.length === 0
      ? incident.loaded && loadedNrcCount > 0
        ? "nrc_incident_only"
        : incident.loaded
          ? "nrc_number_missing"
          : "incident_missing"
      : classifyEnforcementChain({
          incidentLoaded: incident.loaded,
          nrcNumbers: input.nrcNumbers,
          loadedNrcCount,
          cases,
        });
  const relatedFederalActions = relatedFederalActionsForIncident(input.reportId, incident.date);
  const steps = sortSteps([
    ...nrc.map((item, index) => nrcTimelineStep(item, index === 0, mismatchedListed.has(item.seqnos), mismatchNotes.some((note) => note.verified_nrc === item.seqnos && !input.nrcNumbers.includes(item.seqnos)))),
    incidentTimelineStep(incident),
    ...cases.flatMap((item) => caseTimelineSteps(item)),
    ...relatedFederalActions.map(relatedFederalActionTimelineStep),
    ...gaps.map(gapStep),
  ]);
  return {
    id: input.reportId,
    href: timelineHref(input.reportId),
    status,
    complete: status === "complete",
    gaps,
    operator_name: incident.operator_name ?? cases[0]?.operator_name ?? nrc.find((item) => item.responsible_company)?.responsible_company ?? null,
    opid: incident.opid ?? cases[0]?.opid ?? null,
    latest_date: latestDate(steps),
    nrc,
    incident,
    cases,
    steps,
  };
}

export function buildNrcOnlyEvent(seqnos: string, report: NrcReport | null): TimelineEvent {
  const nrc = [nrcStep(seqnos, report)];
  const gaps = [
    report
      ? "No matching PHMSA incident filing is loaded for this NRC report number."
      : "This NRC report number is not in the loaded NRC archive.",
  ];
  const steps = sortSteps([...nrc.map((item) => nrcTimelineStep(item, true)), ...gaps.map(gapStep)]);
  return {
    id: seqnos,
    href: nrcTimelineHref(seqnos),
    status: "nrc_only",
    complete: false,
    gaps,
    operator_name: report?.responsible_company ?? null,
    opid: null,
    latest_date: report?.received_on ?? null,
    nrc,
    incident: null,
    cases: [],
    steps,
  };
}

export function buildCaseOnlyEvent(record: PhmsaRecord, doj: DojResolution | null): TimelineEvent {
  const cases = [caseStep(record, doj)];
  const gaps = ["This enforcement case does not store a PHMSA incident Report_Number."];
  const steps = sortSteps([...cases.flatMap((item) => caseTimelineSteps(item)), ...gaps.map(gapStep)]);
  return {
    id: record.case_or_report_id,
    href: timelineHref(record.case_or_report_id),
    status: "case_only",
    complete: false,
    gaps,
    operator_name: record.operator_name,
    opid: record.opid,
    latest_date: record.date,
    nrc: [],
    incident: null,
    cases,
    steps,
  };
}

export function coverageFromEvents(
  events: TimelineEvent[],
  extras: { enforcementCases: number; nrcIncidentWithoutEnforcement: number },
): TimelineCoverage {
  const linked = events.filter((event) => event.cases.length > 0 && event.incident);
  const operators = new Set<string>();
  const linkedCaseIds = new Set<string>();
  const dojCaseIds = new Set<string>();
  for (const event of linked) {
    if (event.opid) operators.add(event.opid);
    for (const item of event.cases) {
      operators.add(item.opid);
      linkedCaseIds.add(item.case_or_report_id);
      if (item.doj) dojCaseIds.add(item.case_or_report_id);
    }
  }
  return {
    enforcementCases: extras.enforcementCases,
    linkedCases: linkedCaseIds.size,
    citedIncidents: linked.length,
    completeChains: linked.filter((event) => event.status === "complete").length,
    openEnforcement: linked.filter((event) => event.status === "open_enforcement").length,
    partialChains: linked.filter((event) => event.status !== "complete" && event.status !== "open_enforcement").length,
    incidentMissing: linked.filter((event) => event.status === "incident_missing").length,
    nrcNumberMissing: linked.filter((event) => event.status === "nrc_number_missing").length,
    nrcReportMissing: linked.filter((event) => event.status === "nrc_report_missing").length,
    nrcIncidentWithoutEnforcement: extras.nrcIncidentWithoutEnforcement,
    operatorsWithLinkedCases: operators.size,
    dojLinkedCases: dojCaseIds.size,
  };
}

export function operatorStats(opid: string, operatorName: string, events: TimelineEvent[], nrcOnly: TimelineEvent[]): OperatorTimelineStats {
  const linked = events.filter((event) => event.cases.some((item) => item.opid === opid) || event.opid === opid);
  const enforcementLinked = linked.filter((event) => event.cases.length > 0);
  const nrcDays: number[] = [];
  const caseDays: number[] = [];
  let assessed = 0;
  let assessedCases = 0;
  let propertyDamage = 0;
  let propertyDamageIncidents = 0;
  const types = new Map<string, number>();
  const seenCases = new Set<string>();
  for (const event of enforcementLinked) {
    const firstNrc = event.nrc.find((item) => item.loaded)?.received_on ?? null;
    const incidentDate = event.incident?.date ?? null;
    const firstCase = [...event.cases].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""))[0];
    const nrcGap = daysBetween(firstNrc, incidentDate);
    const caseGap = daysBetween(incidentDate, firstCase?.date ?? null);
    if (nrcGap != null) nrcDays.push(nrcGap);
    if (caseGap != null) caseDays.push(caseGap);
    if (event.incident?.loaded && event.incident.property_damage != null) {
      propertyDamage += event.incident.property_damage;
      propertyDamageIncidents += 1;
    }
    for (const item of event.cases) {
      if (item.opid !== opid || seenCases.has(item.case_or_report_id)) continue;
      seenCases.add(item.case_or_report_id);
      const label = item.case_type || "Case type not stored";
      types.set(label, (types.get(label) ?? 0) + 1);
      if (item.assessed_penalty != null) {
        assessed += item.assessed_penalty;
        assessedCases += 1;
      }
    }
  }
  return {
    opid,
    operator_name: operatorName,
    linkedCases: seenCases.size,
    citedIncidents: enforcementLinked.length,
    completeChains: enforcementLinked.filter((event) => event.status === "complete").length,
    openEnforcement: enforcementLinked.filter((event) => event.status === "open_enforcement").length,
    partialChains: enforcementLinked.filter((event) => event.status !== "complete" && event.status !== "open_enforcement").length,
    nrcIncidentWithoutEnforcement: nrcOnly.length,
    medianDaysNrcToIncident: median(nrcDays),
    nrcToIncidentCount: nrcDays.length,
    medianDaysIncidentToCase: median(caseDays),
    incidentToCaseCount: caseDays.length,
    assessed,
    assessedCases,
    propertyDamage,
    propertyDamageIncidents,
    caseTypes: [...types.entries()]
      .map(([label, cases]) => ({ label, cases }))
      .sort((a, b) => b.cases - a.cases || a.label.localeCompare(b.label)),
  };
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? null;
  const left = sorted[mid - 1];
  const right = sorted[mid];
  if (left == null || right == null) return null;
  return Math.round((left + right) / 2);
}

export function eventTouchesOperator(event: TimelineEvent, opid: string): boolean {
  if (event.opid === opid) return true;
  return event.cases.some((item) => item.opid === opid);
}

function nrcStep(seqnos: string, report: NrcReport | null): TimelineNrc {
  return {
    seqnos,
    received_on: report?.received_on ?? null,
    received_at: report?.received_at ?? null,
    responsible_company: report?.responsible_company ?? null,
    incident_type: report?.incident_type ?? null,
    city: report?.city ?? null,
    state: report?.state ?? null,
    loaded: report != null,
  };
}

function incidentStep(
  reportId: string,
  incident: PhmsaRecord | null,
  cited: RelatedIncidentReport | null,
  nrcNumbers: string[],
): TimelineIncident {
  return {
    report_id: reportId,
    loaded: incident != null,
    date: incident?.date ?? cited?.incident_date ?? null,
    opid: incident?.opid ?? null,
    operator_name: incident?.operator_name ?? null,
    title: incident?.title ?? null,
    state: incident?.state ?? cited?.state ?? null,
    city: incident?.city ?? null,
    property_damage: incident?.property_damage ?? null,
    nrc_report_numbers: nrcNumbers,
    system_label: cited?.system_label ?? incident?.system_type ?? null,
    report_number: cited?.report_number ?? null,
  };
}

function caseStep(record: PhmsaRecord, doj: DojResolution | null, linkSource: "report_number" | "verified" = "report_number"): TimelineCase {
  const penalty = civilPenaltyView(record, doj, record.case_or_report_id);
  return {
    case_or_report_id: record.case_or_report_id,
    date: record.date,
    closed_date: record.closed_date,
    latest_order_type: record.latest_order_type,
    latest_order_date: record.latest_order_date,
    resolution_type: record.resolution_type ?? null,
    resolution_date: record.resolution_date ?? null,
    opid: record.opid,
    operator_name: record.operator_name,
    case_type: record.case_type,
    status: record.status,
    title: record.title,
    penalty_line: penalty?.line ?? null,
    assessed_penalty: record.assessed_penalty,
    link_source: linkSource,
    doj,
  };
}

function incidentGaps(input: {
  incidentLoaded: boolean;
  nrcNumbers: string[];
  nrc: TimelineNrc[];
  cases: TimelineCase[];
    citedId: string;
    mismatchNotes: { listed_nrc: string; verified_nrc: string; note: string }[];
}): string[] {
  const gaps: string[] = [];
  if (!input.incidentLoaded) {
    gaps.push(`PHMSA cites incident report ${input.citedId}, and that filing is not in the loaded incident archive.`);
  }
  if (input.incidentLoaded && input.nrcNumbers.length === 0) {
    gaps.push("This incident filing does not store an NRC report number.");
  }
  for (const note of input.mismatchNotes) {
    gaps.push(`${note.note} ${note.verified_nrc}.`);
  }
  const mismatched = new Set(input.mismatchNotes.map((note) => note.listed_nrc));
  for (const item of input.nrc) {
    if (!item.loaded && mismatched.has(item.seqnos)) {
      gaps.push(`NRC report ${item.seqnos} is listed on the incident filing and is not in the loaded NRC archive.`);
    } else if (!item.loaded && input.mismatchNotes.some((note) => note.verified_nrc === item.seqnos)) {
      gaps.push(`Verified NRC report ${item.seqnos} is not in the loaded NRC archive.`);
    } else if (!item.loaded) {
      gaps.push(`NRC report ${item.seqnos} is stored on the incident filing and is not in the loaded NRC archive.`);
    }
  }
  if (input.cases.length === 0) {
    gaps.push("No enforcement case in the loaded archive cites this incident report number.");
  }
  return gaps;
}

function nrcTimelineStep(item: TimelineNrc, initial: boolean, mismatched = false, verified = false): TimelineStep {
  const place = [item.city, item.state].filter(Boolean).join(", ");
  const label = mismatched
    ? "Listed NRC notification"
    : verified
      ? "Verified NRC notification"
      : initial
        ? "NRC initial notification"
        : "Additional NRC notification";
  return {
    kind: item.loaded ? "nrc" : "gap",
    date: item.received_on,
    sort: STAGE.nrc,
    label,
    detail: item.loaded
      ? [`NRC ${item.seqnos}`, item.incident_type, item.responsible_company, place || null].filter(Boolean).join(" · ")
      : `NRC ${item.seqnos} is not in the loaded archive`,
    href: item.loaded ? `/nrc/${encodeURIComponent(item.seqnos)}` : null,
  };
}

function incidentTimelineStep(incident: TimelineIncident): TimelineStep {
  if (!incident.loaded) {
    return {
      kind: "gap",
      date: incident.date,
      sort: STAGE.incident,
      label: "PHMSA incident report",
      detail: `${incident.report_id} is not in the loaded incident archive`,
      href: null,
    };
  }
  const place = [incident.city, incident.state].filter(Boolean).join(", ");
  return {
    kind: "incident",
    date: incident.date,
    sort: STAGE.incident,
    label: "PHMSA incident report",
    detail: [incident.report_id, incident.title, place || null].filter(Boolean).join(" · "),
    href: `/records/${encodeURIComponent(incident.report_id)}`,
  };
}

function caseTimelineSteps(item: TimelineCase): TimelineStep[] {
  const steps: TimelineStep[] = [
    {
      kind: "enforcement",
      date: item.date,
      sort: STAGE.enforcement,
      label: item.link_source === "verified" ? `${item.case_type || "PHMSA enforcement action"} · verified incident link` : item.case_type || "PHMSA enforcement action",
      detail: [item.case_or_report_id, item.status, item.operator_name].filter(Boolean).join(" · "),
      href: `/records/${encodeURIComponent(item.case_or_report_id)}`,
    },
  ];
  if (item.penalty_line) {
    const closed = isClosedCase(item);
    steps.push({
      kind: "outcome",
      date: outcomeStepDate(item),
      sort: STAGE.outcome,
      label: `${closed ? "Enforcement outcome, closed" : "Enforcement outcome"} · ${item.case_or_report_id}`,
      detail: [item.case_type, item.status, item.penalty_line].filter(Boolean).join(" · "),
      href: `/records/${encodeURIComponent(item.case_or_report_id)}`,
    });
  }
  if (item.doj) {
    const numbers = item.doj.case_numbers.filter(Boolean).join(", ");
    steps.push({
      kind: "doj",
      date: null,
      sort: STAGE.doj,
      label: "DOJ referral",
      detail: [
        "Named on PHMSA's DOJ cases listing",
        numbers || null,
        item.doj.civil_penalty != null ? `civil penalty ${formatDojMoney(item.doj.civil_penalty)}` : null,
      ]
        .filter(Boolean)
        .join(" · "),
      href: "/doj-cases",
    });
  }
  return steps;
}

function relatedFederalActionTimelineStep(action: IncidentRelatedFederalAction): TimelineStep {
  return {
    kind: "doj",
    date: relatedFederalActionTimelineDate(action),
    sort: STAGE.doj,
    label: `Related federal action · ${action.label}`,
    detail: relatedFederalActionTimelineDetail(action),
    href: action.source_url,
  };
}

function gapStep(text: string): TimelineStep {
  return { kind: "gap", date: null, sort: STAGE.gap, label: "Gap in the stored record", detail: text, href: null };
}

function sortSteps(steps: TimelineStep[]): TimelineStep[] {
  const dated = steps.filter((step) => step.date).sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.sort - b.sort || a.label.localeCompare(b.label));
  const undated = steps.filter((step) => !step.date).sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label));
  const ordered = [...dated];
  for (const step of undated) {
    const index = ordered.findIndex((item) => item.sort > step.sort);
    if (index === -1) ordered.push(step);
    else ordered.splice(index, 0, step);
  }
  return ordered;
}

function latestDate(steps: TimelineStep[]): string | null {
  const dates = steps.map((step) => step.date).filter((value): value is string => Boolean(value));
  if (dates.length === 0) return null;
  return dates.sort((a, b) => b.localeCompare(a))[0] ?? null;
}

function formatDojMoney(value: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}
