import { formatSignedPercent } from "@/lib/penalty";
import type { PhmsaRecord } from "@/lib/types";

export const OUTCOME_KEYS = [
  "assessed_same",
  "assessed_reduced",
  "assessed_zero",
  "assessed_increased",
  "withdrawn",
  "not_yet_assessed",
  "incomplete",
] as const;

export type OutcomeKey = (typeof OUTCOME_KEYS)[number];

export const OUTCOME_LABELS: Record<OutcomeKey, string> = {
  assessed_same: "Assessed at the proposed amount",
  assessed_reduced: "Assessed below the proposed amount",
  assessed_zero: "Assessed $0",
  assessed_increased: "Assessed above the proposed amount",
  withdrawn: "Withdrawn, no penalty",
  not_yet_assessed: "Not yet assessed",
  incomplete: "Assessed amount stored without a proposed penalty",
};

export const REGION_ORDER = ["Eastern", "Southern", "Central", "Southwest", "Western", "Headquarters"] as const;

export interface OutcomeCase {
  case_or_report_id: string;
  operator_name: string;
  opid: string;
  region: string | null;
  case_type: string | null;
  status: string | null;
  date: string | null;
  closed_date: string | null;
  proposed_penalty: number | null;
  assessed_penalty: number | null;
  collected_penalty: number | null;
  latest_order_type: string | null;
  latest_order_date: string | null;
  resolution_type?: string | null;
  resolution_date?: string | null;
  penalty_withdrawn_date?: string | null;
  penalty_reduction_basis?: string[] | null;
  data_as_of: string | null;
}

export interface OutcomeBucket {
  key: OutcomeKey;
  label: string;
  cases: number;
  proposed: number;
  assessed: number;
  assessedCases: number;
  medianDaysToClose: number | null;
  closedWithDays: number;
}

export interface RegionOutcome {
  region: string;
  cases: number;
  proposedCases: number;
  proposed: number;
  assessed: number;
  assessedCases: number;
  percent: string | null;
  reduced: number;
  assessedZero: number;
  withdrawn: number;
  notYetAssessed: number;
  pendingProposed: number;
  closed: number;
  medianDaysToClose: number | null;
  closedWithDays: number;
  medianDaysToCloseProposed: number | null;
  closedProposedWithDays: number;
}

export interface NamedCase {
  case_or_report_id: string;
  operator_name: string;
  region: string | null;
  date: string | null;
  closed_date: string | null;
  proposed_penalty: number | null;
  assessed_penalty: number | null;
  days: number | null;
  outcome: OutcomeKey;
  withdrawnDate: string | null;
  withdrawnDateMissing: boolean;
  dojListed: boolean;
  dojCivilPenalty: number | null;
  dojCaseNumbers: string[];
}

export interface OutcomeDojCase {
  cpfs: string[];
  civil_penalty: number | null;
  case_numbers: string[];
}

export interface ReductionBasisCount {
  label: string;
  cases: number;
}

export interface FieldCoverage {
  resolutionFieldsLoaded: boolean;
  withdrawnDatesStored: number;
  reductionBasisStored: number;
  closedDateMissing: number;
  openedDateMissing: number;
  regionMissing: number;
  assessedWithoutProposed: number;
  positiveAssessedWithoutProposed: number;
  assessedZeroWithoutProposed: number;
}

export interface OutcomesSnapshot {
  dataAsOf: string | null;
  source: "postgres" | "seed";
  enforcementCases: number;
  closedCases: number;
  openCases: number;
  proposedCases: number;
  proposed: number;
  assessed: number;
  assessedCases: number;
  collected: number;
  collectedCases: number;
  percent: string | null;
  outcomes: OutcomeBucket[];
  regions: RegionOutcome[];
  medianDaysToClose: number | null;
  closedWithDays: number;
  medianDaysToCloseProposed: number | null;
  closedProposedWithDays: number;
  medianDaysOpenProposed: number | null;
  openProposedWithDays: number;
  reductionBasis: ReductionBasisCount[];
  reducedWithoutBasis: number;
  largestReductions: NamedCase[];
  withdrawnCases: NamedCase[];
  longestOpen: NamedCase[];
  coverage: FieldCoverage;
}

const LIST_LIMIT = 12;

export function outcomeCaseFromRecord(record: PhmsaRecord): OutcomeCase | null {
  if (record.record_type !== "enforcement") return null;
  return {
    case_or_report_id: record.case_or_report_id,
    operator_name: record.operator_name,
    opid: record.opid,
    region: record.region,
    case_type: record.case_type,
    status: record.status,
    date: record.date,
    closed_date: record.closed_date,
    proposed_penalty: record.proposed_penalty,
    assessed_penalty: record.assessed_penalty,
    collected_penalty: record.collected_penalty,
    latest_order_type: record.latest_order_type,
    latest_order_date: record.latest_order_date,
    resolution_type: record.resolution_type,
    resolution_date: record.resolution_date,
    penalty_withdrawn_date: record.penalty_withdrawn_date,
    penalty_reduction_basis: record.penalty_reduction_basis,
    data_as_of: record.data_as_of,
  };
}

export function hasProposedPenalty(record: Pick<OutcomeCase, "proposed_penalty">): boolean {
  return record.proposed_penalty != null && record.proposed_penalty > 0;
}

export function isClosedCase(record: Pick<OutcomeCase, "closed_date" | "status">): boolean {
  return Boolean(record.closed_date) || /^closed$/i.test(record.status ?? "");
}

/**
 * Same withdrawal test the case page uses. A withdrawn date or a resolution
 * type that names a withdrawal is a source fact. A closed case with a proposed
 * penalty and no assessed amount is the case-page "Withdrawn, no penalty" rule.
 */
export function isWithdrawnOutcome(record: OutcomeCase): boolean {
  if (record.penalty_withdrawn_date) return true;
  if (/withdraw/i.test(record.resolution_type ?? "")) return true;
  return isClosedCase(record) && record.assessed_penalty == null && hasProposedPenalty(record);
}

export function classifyOutcome(record: OutcomeCase): OutcomeKey | null {
  if (!hasProposedPenalty(record) && record.assessed_penalty == null && !isWithdrawnOutcome(record)) {
    return null;
  }
  if (isWithdrawnOutcome(record) && (record.assessed_penalty == null || record.penalty_withdrawn_date || /withdraw/i.test(record.resolution_type ?? ""))) {
    return "withdrawn";
  }
  if (record.assessed_penalty === 0) return "assessed_zero";
  if (record.assessed_penalty != null && record.proposed_penalty != null && record.proposed_penalty > 0) {
    if (record.assessed_penalty < record.proposed_penalty) return "assessed_reduced";
    if (record.assessed_penalty > record.proposed_penalty) return "assessed_increased";
    return "assessed_same";
  }
  if (record.assessed_penalty != null && record.assessed_penalty > 0 && !hasProposedPenalty(record)) {
    return "incomplete";
  }
  if (hasProposedPenalty(record) && record.assessed_penalty == null && !isClosedCase(record)) {
    return "not_yet_assessed";
  }
  if (hasProposedPenalty(record)) return "incomplete";
  return null;
}

export function daysBetween(start: string | null | undefined, end: string | null | undefined): number | null {
  const from = parseIsoDate(start);
  const to = parseIsoDate(end);
  if (!from || !to) return null;
  const days = Math.round((to - from) / 86_400_000);
  return days >= 0 ? days : null;
}

export function parseAsOfDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const iso = value.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const us = value.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!us) return null;
  const month = us[1].padStart(2, "0");
  const day = us[2].padStart(2, "0");
  return `${us[3]}-${month}-${day}`;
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

export interface OutcomesYearFilter {
  yearFrom: number | null;
  yearTo: number | null;
}

export interface OutcomesYearFacets {
  yearMin: number;
  yearMax: number;
  years: number[];
}

export function openedYear(date: string | null | undefined): number | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}/.test(date)) return null;
  const year = Number(date.slice(0, 4));
  return Number.isInteger(year) && year >= 1900 && year <= 2100 ? year : null;
}

export function outcomesYearFacets(records: OutcomeCase[]): OutcomesYearFacets {
  const years = [...new Set(records.map((record) => openedYear(record.date)).filter((year): year is number => year != null))].sort(
    (a, b) => b - a,
  );
  const yearMax = years[0] ?? new Date().getUTCFullYear();
  const yearMin = years[years.length - 1] ?? yearMax;
  return { yearMin, yearMax, years };
}

export function parseOutcomesYearFilter(
  params: URLSearchParams | Record<string, string | string[] | undefined>,
  facets: OutcomesYearFacets,
): OutcomesYearFilter {
  let yearFrom = parseYearParam(readParam(params, "from"), facets);
  let yearTo = parseYearParam(readParam(params, "to"), facets);
  if (yearFrom != null && yearTo != null && yearFrom > yearTo) {
    const swap = yearFrom;
    yearFrom = yearTo;
    yearTo = swap;
  }
  return { yearFrom, yearTo };
}

export function isOutcomesYearFiltered(filter: OutcomesYearFilter): boolean {
  return filter.yearFrom != null || filter.yearTo != null;
}

export function filterOutcomesByOpenedYear(
  records: OutcomeCase[],
  filter: OutcomesYearFilter,
): { records: OutcomeCase[]; omittedUndated: number } {
  if (!isOutcomesYearFiltered(filter)) return { records, omittedUndated: 0 };
  const kept: OutcomeCase[] = [];
  let omittedUndated = 0;
  for (const record of records) {
    const year = openedYear(record.date);
    if (year == null) {
      omittedUndated += 1;
      continue;
    }
    if (filter.yearFrom != null && year < filter.yearFrom) continue;
    if (filter.yearTo != null && year > filter.yearTo) continue;
    kept.push(record);
  }
  return { records: kept, omittedUndated };
}

export function outcomesYearLead(filter: OutcomesYearFilter): string | null {
  if (!isOutcomesYearFiltered(filter)) return null;
  if (filter.yearFrom != null && filter.yearTo != null && filter.yearFrom === filter.yearTo) {
    return `Showing cases opened in ${filter.yearFrom}.`;
  }
  if (filter.yearFrom != null && filter.yearTo != null) {
    return `Showing cases opened from ${filter.yearFrom} through ${filter.yearTo}.`;
  }
  if (filter.yearFrom != null) return `Showing cases opened in ${filter.yearFrom} or later.`;
  return `Showing cases opened in ${filter.yearTo} or earlier.`;
}

function readParam(params: URLSearchParams | Record<string, string | string[] | undefined>, key: string): string {
  if (params instanceof URLSearchParams) return (params.get(key) ?? "").trim();
  const value = params[key];
  const raw = Array.isArray(value) ? value[0] : value;
  return (raw ?? "").trim();
}

function parseYearParam(raw: string, facets: OutcomesYearFacets): number | null {
  if (!/^\d{4}$/.test(raw)) return null;
  const year = Number(raw);
  const min = Math.min(facets.yearMin, 2002);
  const max = Math.max(facets.yearMax, new Date().getUTCFullYear());
  if (!Number.isInteger(year) || year < min || year > max) return null;
  return year;
}

export function resolutionFieldsLoaded(records: OutcomeCase[]): boolean {
  return records.some(
    (record) =>
      record.resolution_type !== undefined ||
      record.resolution_date !== undefined ||
      record.penalty_withdrawn_date !== undefined ||
      record.penalty_reduction_basis !== undefined,
  );
}

export function buildOutcomesSnapshot(
  records: OutcomeCase[],
  source: "postgres" | "seed",
  dojCases: OutcomeDojCase[] = [],
): OutcomesSnapshot {
  const enforcement = records;
  const proposedCases = enforcement.filter(hasProposedPenalty);
  const assessedRows = enforcement.filter((record) => record.assessed_penalty != null);
  const collectedRows = enforcement.filter((record) => record.collected_penalty != null);
  const proposed = proposedCases.reduce((sum, record) => sum + (record.proposed_penalty ?? 0), 0);
  const assessed = assessedRows.reduce((sum, record) => sum + (record.assessed_penalty ?? 0), 0);
  const collected = collectedRows.reduce((sum, record) => sum + (record.collected_penalty ?? 0), 0);
  const dataAsOf = mostCommon(enforcement.map((record) => record.data_as_of).filter((value): value is string => Boolean(value)));
  const asOfDate = parseAsOfDate(dataAsOf);
  const fieldsLoaded = resolutionFieldsLoaded(enforcement);

  const buckets = new Map<OutcomeKey, OutcomeCase[]>();
  for (const key of OUTCOME_KEYS) buckets.set(key, []);
  for (const record of enforcement) {
    const key = classifyOutcome(record);
    if (!key) continue;
    buckets.get(key)?.push(record);
  }

  const outcomes = OUTCOME_KEYS.map((key) => {
    const rows = buckets.get(key) ?? [];
    const days = rows.map((record) => daysBetween(record.date, record.closed_date)).filter((value): value is number => value != null);
    return {
      key,
      label: OUTCOME_LABELS[key],
      cases: rows.length,
      proposed: rows.reduce((sum, record) => sum + (record.proposed_penalty ?? 0), 0),
      assessed: rows.reduce((sum, record) => sum + (record.assessed_penalty ?? 0), 0),
      assessedCases: rows.filter((record) => record.assessed_penalty != null).length,
      medianDaysToClose: median(days),
      closedWithDays: days.length,
    };
  }).filter((bucket) => bucket.cases > 0);

  const regionNames = [...new Set(enforcement.map((record) => record.region?.trim() || ""))];
  const regions = regionNames
    .map((name) => regionOutcome(name, enforcement.filter((record) => (record.region?.trim() || "") === name)))
    .sort(compareRegions);

  const closedDays = enforcement
    .map((record) => daysBetween(record.date, record.closed_date))
    .filter((value): value is number => value != null);
  const closedProposedDays = proposedCases
    .map((record) => daysBetween(record.date, record.closed_date))
    .filter((value): value is number => value != null);
  const openProposedDays = proposedCases
    .filter((record) => !isClosedCase(record) && record.assessed_penalty == null)
    .map((record) => daysBetween(record.date, asOfDate))
    .filter((value): value is number => value != null);

  const reduced = enforcement.filter((record) => classifyOutcome(record) === "assessed_reduced" || classifyOutcome(record) === "assessed_zero");
  const basisCounts = new Map<string, number>();
  let reducedWithoutBasis = 0;
  for (const record of reduced) {
    const basis = (record.penalty_reduction_basis ?? []).filter((item) => item.trim());
    if (basis.length === 0) {
      reducedWithoutBasis += 1;
      continue;
    }
    for (const label of basis) basisCounts.set(label, (basisCounts.get(label) ?? 0) + 1);
  }

  return {
    dataAsOf,
    source,
    enforcementCases: enforcement.length,
    closedCases: enforcement.filter(isClosedCase).length,
    openCases: enforcement.filter((record) => !isClosedCase(record)).length,
    proposedCases: proposedCases.length,
    proposed,
    assessed,
    assessedCases: assessedRows.length,
    collected,
    collectedCases: collectedRows.length,
    percent: formatSignedPercent(assessed, proposed),
    outcomes,
    regions,
    medianDaysToClose: median(closedDays),
    closedWithDays: closedDays.length,
    medianDaysToCloseProposed: median(closedProposedDays),
    closedProposedWithDays: closedProposedDays.length,
    medianDaysOpenProposed: median(openProposedDays),
    openProposedWithDays: openProposedDays.length,
    reductionBasis: [...basisCounts.entries()]
      .map(([label, cases]) => ({ label, cases }))
      .sort((a, b) => b.cases - a.cases || a.label.localeCompare(b.label)),
    reducedWithoutBasis,
    largestReductions: namedList(
      enforcement.filter((record) => classifyOutcome(record) === "assessed_reduced"),
      (a, b) => reductionAmount(b) - reductionAmount(a) || a.case_or_report_id.localeCompare(b.case_or_report_id),
    ),
    withdrawnCases: namedList(
      enforcement.filter((record) => classifyOutcome(record) === "withdrawn"),
      (a, b) => (b.proposed_penalty ?? 0) - (a.proposed_penalty ?? 0) || a.case_or_report_id.localeCompare(b.case_or_report_id),
      null,
      dojCases,
    ),
    longestOpen: namedList(
      proposedCases.filter((record) => !isClosedCase(record) && record.assessed_penalty == null),
      (a, b) => (daysBetween(b.date, asOfDate) ?? -1) - (daysBetween(a.date, asOfDate) ?? -1) || a.case_or_report_id.localeCompare(b.case_or_report_id),
      asOfDate,
    ),
    coverage: {
      resolutionFieldsLoaded: fieldsLoaded,
      withdrawnDatesStored: enforcement.filter((record) => Boolean(record.penalty_withdrawn_date)).length,
      reductionBasisStored: enforcement.filter((record) => (record.penalty_reduction_basis ?? []).length > 0).length,
      closedDateMissing: enforcement.filter((record) => isClosedCase(record) && !record.closed_date).length,
      openedDateMissing: enforcement.filter((record) => !record.date).length,
      regionMissing: enforcement.filter((record) => !record.region?.trim()).length,
      assessedWithoutProposed: enforcement.filter((record) => record.assessed_penalty != null && !hasProposedPenalty(record)).length,
      positiveAssessedWithoutProposed: enforcement.filter(
        (record) => record.assessed_penalty != null && record.assessed_penalty > 0 && !hasProposedPenalty(record),
      ).length,
      assessedZeroWithoutProposed: enforcement.filter((record) => record.assessed_penalty === 0 && !hasProposedPenalty(record)).length,
    },
  };
}

function regionOutcome(name: string, rows: OutcomeCase[]): RegionOutcome {
  const proposedRows = rows.filter(hasProposedPenalty);
  const assessedRows = rows.filter((record) => record.assessed_penalty != null);
  const proposed = proposedRows.reduce((sum, record) => sum + (record.proposed_penalty ?? 0), 0);
  const assessed = assessedRows.reduce((sum, record) => sum + (record.assessed_penalty ?? 0), 0);
  const closedDays = rows.map((record) => daysBetween(record.date, record.closed_date)).filter((value): value is number => value != null);
  const closedProposedDays = proposedRows
    .map((record) => daysBetween(record.date, record.closed_date))
    .filter((value): value is number => value != null);
  return {
    region: name || "Region not in the source",
    cases: rows.length,
    proposedCases: proposedRows.length,
    proposed,
    assessed,
    assessedCases: assessedRows.length,
    percent: formatSignedPercent(assessed, proposed),
    reduced: proposedRows.filter((record) => classifyOutcome(record) === "assessed_reduced").length,
    assessedZero: rows.filter((record) => classifyOutcome(record) === "assessed_zero").length,
    withdrawn: rows.filter((record) => classifyOutcome(record) === "withdrawn").length,
    notYetAssessed: proposedRows.filter((record) => classifyOutcome(record) === "not_yet_assessed").length,
    pendingProposed: proposedRows
      .filter((record) => classifyOutcome(record) === "not_yet_assessed")
      .reduce((sum, record) => sum + (record.proposed_penalty ?? 0), 0),
    closed: rows.filter(isClosedCase).length,
    medianDaysToClose: median(closedDays),
    closedWithDays: closedDays.length,
    medianDaysToCloseProposed: median(closedProposedDays),
    closedProposedWithDays: closedProposedDays.length,
  };
}

function namedList(
  rows: OutcomeCase[],
  compare: (a: OutcomeCase, b: OutcomeCase) => number,
  asOfDate: string | null = null,
  dojCases: OutcomeDojCase[] = [],
): NamedCase[] {
  return [...rows].sort(compare).slice(0, LIST_LIMIT).map((record) => {
    const doj = dojCases.find((item) => item.cpfs.includes(record.case_or_report_id)) ?? null;
    return {
      case_or_report_id: record.case_or_report_id,
      operator_name: record.operator_name,
      region: record.region,
      date: record.date,
      closed_date: record.closed_date,
      proposed_penalty: record.proposed_penalty,
      assessed_penalty: record.assessed_penalty,
      days: record.closed_date ? daysBetween(record.date, record.closed_date) : daysBetween(record.date, asOfDate),
      outcome: classifyOutcome(record) ?? "incomplete",
      withdrawnDate: record.penalty_withdrawn_date ?? null,
      withdrawnDateMissing: classifyOutcome(record) === "withdrawn" && !record.penalty_withdrawn_date,
      dojListed: doj != null,
      dojCivilPenalty: doj?.civil_penalty ?? null,
      dojCaseNumbers: doj?.case_numbers.filter(Boolean) ?? [],
    };
  });
}

function reductionAmount(record: OutcomeCase): number {
  if (record.proposed_penalty == null || record.assessed_penalty == null) return 0;
  return record.proposed_penalty - record.assessed_penalty;
}

function compareRegions(a: RegionOutcome, b: RegionOutcome): number {
  const ai = REGION_ORDER.indexOf(a.region as (typeof REGION_ORDER)[number]);
  const bi = REGION_ORDER.indexOf(b.region as (typeof REGION_ORDER)[number]);
  if (ai !== -1 || bi !== -1) return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  if (a.region === "Region not in the source") return 1;
  if (b.region === "Region not in the source") return -1;
  return a.region.localeCompare(b.region);
}

function parseIsoDate(value: string | null | undefined): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;
  return Date.UTC(year, month - 1, day);
}

function mostCommon(values: string[]): string | null {
  if (values.length === 0) return null;
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
}
