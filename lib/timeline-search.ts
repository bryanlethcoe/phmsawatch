import { catalogMatchesQuery, normalizeCatalogSearch } from "@/lib/catalog";
import { anyNameQueryHit } from "@/lib/name-search";
import { pageHref } from "@/lib/paging";
import type { TimelineEvent } from "@/lib/timelines";
import type { NrcReport, PhmsaRecord } from "@/lib/types";

export const TIMELINE_QUERY_MAX = 200;

export interface TimelineSearchDoc {
  blob: string;
  names: string[];
}

export interface TimelineSearchSource {
  event: TimelineEvent;
  incident?: Pick<
    PhmsaRecord,
    | "summary"
    | "narrative"
    | "system_type"
    | "pipeline_type_raw"
    | "commodity"
    | "facility_name"
    | "cause"
    | "subcause"
    | "region"
    | "cfr_sections"
    | "violation_categories"
    | "operator_name"
    | "opid"
    | "city"
    | "state"
    | "title"
  > | null;
  cases?: Array<
    Pick<
      PhmsaRecord,
      | "case_or_report_id"
      | "operator_name"
      | "opid"
      | "title"
      | "summary"
      | "case_type"
      | "status"
      | "system_type"
      | "pipeline_type_raw"
      | "state"
      | "city"
      | "region"
      | "commodity"
      | "facility_name"
      | "cause"
      | "cfr_sections"
      | "violation_categories"
    >
  >;
  nrcReports?: Array<
    Pick<
      NrcReport,
      | "seqnos"
      | "responsible_company"
      | "city"
      | "state"
      | "county"
      | "incident_type"
      | "incident_cause"
      | "pipeline_type"
      | "description"
    >
  >;
  aliases?: readonly string[];
  companyNames?: readonly (string | null | undefined)[];
}

export interface TimelineOperatorChoice {
  opid: string;
  operator_name: string;
  linkedCases: number;
}

/** Read the timelines search box. Compare-page `left` / `right` values are ignored. */
export function parseTimelineQuery(
  params: URLSearchParams | Record<string, string | string[] | undefined>,
): string {
  let raw = "";
  if (params instanceof URLSearchParams) {
    raw = params.get("q") ?? "";
  } else {
    const value = params.q;
    raw = Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
  }
  return raw.trim().slice(0, TIMELINE_QUERY_MAX);
}

export function timelineListHref(query: string, page = 1): string {
  return pageHref("/timelines", query ? { q: query } : {}, page);
}

export function timelineSearchDoc(source: TimelineSearchSource): TimelineSearchDoc {
  const { event } = source;
  const names = uniqueText([
    event.operator_name,
    event.incident?.operator_name,
    ...event.cases.map((item) => item.operator_name),
    ...event.nrc.map((item) => item.responsible_company),
    source.incident?.operator_name,
    ...(source.cases ?? []).map((item) => item.operator_name),
    ...(source.nrcReports ?? []).map((item) => item.responsible_company),
    ...(source.aliases ?? []),
    ...(source.companyNames ?? []),
  ]);
  const blob = normalizeCatalogSearch(
    uniqueText([
      event.id,
      event.opid,
      event.operator_name,
      event.incident?.report_id,
      event.incident?.report_number,
      event.incident?.title,
      event.incident?.operator_name,
      event.incident?.opid,
      event.incident?.city,
      event.incident?.state,
      event.incident?.system_label,
      ...(event.incident?.nrc_report_numbers ?? []),
      ...event.nrc.flatMap((item) => [item.seqnos, item.responsible_company, item.incident_type, item.city, item.state]),
      ...event.cases.flatMap((item) => [
        item.case_or_report_id,
        item.operator_name,
        item.opid,
        item.case_type,
        item.status,
        item.title,
      ]),
      source.incident?.summary,
      source.incident?.narrative,
      source.incident?.system_type,
      source.incident?.pipeline_type_raw,
      source.incident?.commodity,
      source.incident?.facility_name,
      source.incident?.cause,
      source.incident?.subcause,
      source.incident?.region,
      source.incident?.city,
      source.incident?.state,
      source.incident?.title,
      ...(source.incident?.cfr_sections ?? []),
      ...(source.incident?.violation_categories ?? []),
      ...(source.cases ?? []).flatMap((item) => [
        item.case_or_report_id,
        item.operator_name,
        item.opid,
        item.title,
        item.summary,
        item.case_type,
        item.status,
        item.system_type,
        item.pipeline_type_raw,
        item.state,
        item.city,
        item.region,
        item.commodity,
        item.facility_name,
        item.cause,
        ...(item.cfr_sections ?? []),
        ...(item.violation_categories ?? []),
      ]),
      ...(source.nrcReports ?? []).flatMap((item) => [
        item.seqnos,
        item.responsible_company,
        item.city,
        item.state,
        item.county,
        item.incident_type,
        item.incident_cause,
        item.pipeline_type,
        item.description,
      ]),
      ...(source.aliases ?? []),
      ...(source.companyNames ?? []),
      ...event.steps
        .filter((step) => step.label.startsWith("Related federal action"))
        .flatMap((step) => [step.label, step.detail]),
    ]).join(" "),
  );
  return { blob, names };
}

export function timelineDocMatches(doc: TimelineSearchDoc | undefined, query: string): boolean {
  const needle = query.trim();
  if (!needle) return true;
  if (!doc) return false;
  if (catalogMatchesQuery(doc.blob, needle)) return true;
  return anyNameQueryHit(doc.names, needle);
}

export function filterTimelineEvents(
  events: readonly TimelineEvent[],
  docs: ReadonlyMap<string, TimelineSearchDoc>,
  query: string,
): TimelineEvent[] {
  const needle = query.trim();
  if (!needle) return [...events];
  return events.filter((event) => timelineDocMatches(docs.get(event.id) ?? timelineSearchDoc({ event }), needle));
}

export function filterTimelineOperators(
  operators: readonly TimelineOperatorChoice[],
  events: readonly TimelineEvent[],
  query: string,
  extras: {
    aliasesByOpid?: ReadonlyMap<string, readonly string[]>;
    companyNamesByOpid?: ReadonlyMap<string, readonly string[]>;
  } = {},
): TimelineOperatorChoice[] {
  const needle = query.trim();
  if (!needle) return [...operators];
  const matchingOpids = new Set<string>();
  for (const event of events) {
    if (event.opid) matchingOpids.add(event.opid);
    for (const item of event.cases) matchingOpids.add(item.opid);
  }
  return operators.filter((operator) => {
    if (matchingOpids.has(operator.opid)) return true;
    const names = [
      operator.operator_name,
      operator.opid,
      ...(extras.aliasesByOpid?.get(operator.opid) ?? []),
      ...(extras.companyNamesByOpid?.get(operator.opid) ?? []),
    ];
    const blob = normalizeCatalogSearch(names.filter(Boolean).join(" "));
    if (catalogMatchesQuery(blob, needle)) return true;
    return anyNameQueryHit(names, needle);
  });
}

function uniqueText(values: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}
