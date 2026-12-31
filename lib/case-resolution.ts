import { openedYear, REGION_ORDER } from "@/lib/outcomes";

export const RESOLUTION_KINDS = ["nopv", "cao", "nopso", "noa"] as const;
export type ResolutionKind = (typeof RESOLUTION_KINDS)[number];

export const RESOLUTION_PERIODS = [
  { id: "2002-2004", label: "2002–2004", from: 2002, to: 2004 },
  { id: "2005-2009", label: "2005–2009", from: 2005, to: 2009 },
  { id: "2010-2014", label: "2010–2014", from: 2010, to: 2014 },
  { id: "2015-2019", label: "2015–2019", from: 2015, to: 2019 },
  { id: "2020-2024", label: "2020–2024", from: 2020, to: 2024 },
  { id: "2025-2026", label: "2025–2026", from: 2025, to: 2026 },
] as const;

export type ResolutionPeriodId = (typeof RESOLUTION_PERIODS)[number]["id"];

export interface ResolutionCase {
  case_or_report_id: string;
  operator_name: string;
  opid: string;
  region: string | null;
  case_type: string | null;
  status: string | null;
  date: string | null;
  closed_date: string | null;
  latest_order_type: string | null;
  latest_order_date: string | null;
  resolution_type?: string | null;
  resolution_date?: string | null;
  penalty_withdrawn_date?: string | null;
  system_type?: string | null;
  state?: string | null;
  data_as_of?: string | null;
}

export interface ResolutionCategory {
  key: string;
  label: string;
  shortLabel: string;
}

export interface ResolutionKindMeta {
  kind: ResolutionKind;
  caseType: string;
  shortLabel: string;
  heading: string;
  searchQuery: string;
  categories: ResolutionCategory[];
  method: string;
}

export const RESOLUTION_KIND_META: Record<ResolutionKind, ResolutionKindMeta> = {
  nopv: {
    kind: "nopv",
    caseType: "Notice of Probable Violation",
    shortLabel: "NOPV",
    heading: "Notices of Probable Violation",
    searchQuery: "Notice of Probable Violation",
    categories: [
      { key: "final_order", label: "Final Order", shortLabel: "Final Order" },
      { key: "consent", label: "Consent agreement or consent order", shortLabel: "Consent" },
      { key: "other", label: "Other", shortLabel: "Other" },
    ],
    method:
      "Each Notice of Probable Violation is classified by its stored resolution type, or by the latest order type when none is stored. An explicit withdrawal counts as Other. A Decision on Petition for Reconsideration after a Final Order counts as Final Order. Consent Agreement, Consent Order, Consent Agreement and Order, and Compromise Agreement and Order count as consent. A case still marked open but with an issued resolving order counts as resolved. Older cases with numeric IDs are included by case type, including NOPVs combined with a Proposed Compliance Order.",
  },
  cao: {
    kind: "cao",
    caseType: "Corrective Action Order",
    shortLabel: "CAO",
    heading: "Corrective Action Orders",
    searchQuery: "Corrective Action Order",
    categories: [
      { key: "closed_or_lifted", label: "Closed or lifted", shortLabel: "Closed or lifted" },
      { key: "decision_on_cao", label: "Decision on CAO", shortLabel: "Decision on CAO" },
      { key: "consent", label: "Consent agreement or consent order", shortLabel: "Consent" },
      { key: "final_order", label: "Final Order", shortLabel: "Final Order" },
      { key: "reconsideration", label: "Decision for Reconsideration", shortLabel: "Reconsideration" },
      { key: "withdrawn", label: "Withdrawn", shortLabel: "Withdrawn" },
      { key: "other", label: "Other", shortLabel: "Other" },
    ],
    method:
      "A Corrective Action Order is the order that opens the case, so a CAO whose latest stored order is still the Corrective Action Order stays open while PHMSA marks the case open. A closed CAO whose latest order is still the Corrective Action Order is counted as closed or lifted. A later Decision on CAO, consent order, Final Order, or Decision for Reconsideration is the resolving order. Withdrawal takes precedence. Older cases with numeric or H-suffixed IDs are included by case type.",
  },
  nopso: {
    kind: "nopso",
    caseType: "Safety Order",
    shortLabel: "NOPSO",
    heading: "Notices of Proposed Safety Order",
    searchQuery: "Safety Order",
    categories: [
      { key: "safety_order", label: "Safety Order", shortLabel: "Safety Order" },
      { key: "consent", label: "Consent agreement or consent order", shortLabel: "Consent" },
      { key: "withdrawn", label: "Withdrawn", shortLabel: "Withdrawn" },
      { key: "other", label: "Other", shortLabel: "Other" },
    ],
    method:
      "PHMSA stores these cases as Safety Order. The export includes Notices of Proposed Safety Order, including cases whose IDs end in NOPSO and older cases whose IDs end in S. Classification uses the stored resolution type, then the latest order type. A Safety Order or a consent order counts as resolved even when the case is still marked open. Withdrawal takes precedence.",
  },
  noa: {
    kind: "noa",
    caseType: "Notice of Amendment",
    shortLabel: "NOA",
    heading: "Notices of Amendment",
    searchQuery: "Notice of Amendment",
    categories: [
      { key: "directing_amendment", label: "Order Directing Amendment", shortLabel: "Directing amendment" },
      { key: "closed_no_order", label: "Closed with no order", shortLabel: "Closed, no order" },
      { key: "consent", label: "Consent agreement or consent order", shortLabel: "Consent" },
      { key: "final_order", label: "Final Order", shortLabel: "Final Order" },
      { key: "reconsideration", label: "Decision for Reconsideration", shortLabel: "Reconsideration" },
      { key: "withdrawn", label: "Withdrawn", shortLabel: "Withdrawn" },
      { key: "other", label: "Other", shortLabel: "Other" },
    ],
    method:
      "A Notice of Amendment is classified by its stored resolution type, or by the latest order type when none is stored. An Order Directing Amendment is counted separately from a closed case that stores no order. Withdrawal takes precedence. Older cases with numeric or M-suffixed IDs are included by case type.",
  },
};

export interface ClassifiedResolution {
  kind: ResolutionKind;
  bucket: string;
  resolved: boolean;
  orderName: string | null;
}

export interface ResolutionCount {
  key: string;
  label: string;
  shortLabel: string;
  cases: number;
  percent: string | null;
  href: string | null;
}

export interface ResolutionPeriodRow {
  id: string;
  label: string;
  resolved: number;
  open: number;
  counts: number[];
  incomplete: boolean;
}

export interface ResolutionRegionRow {
  region: string;
  resolved: number;
  open: number;
  counts: ResolutionCount[];
  href: string | null;
}

export interface ResolutionSnapshot {
  kind: ResolutionKind;
  meta: ResolutionKindMeta;
  total: number;
  resolved: number;
  open: number;
  categories: ResolutionCount[];
  otherDetail: { withdrawn: number; otherOrder: number; closedNoOrder: number } | null;
  periods: ResolutionPeriodRow[];
  regions: ResolutionRegionRow[];
  omittedUndated: number;
}

export interface OperatorResolutionLine {
  kind: ResolutionKind;
  shortLabel: string;
  total: number;
  resolved: number;
  open: number;
  parts: { label: string; cases: number }[];
  href: string;
}

export function resolutionKindFromCaseType(caseType: string | null | undefined): ResolutionKind | null {
  const text = (caseType ?? "").trim().toLowerCase();
  if (!text) return null;
  if (text === "nopv" || text.includes("probable violation")) return "nopv";
  if (text === "cao" || text.includes("corrective action")) return "cao";
  if (text === "nopso" || text.includes("proposed safety") || text === "safety order") return "nopso";
  if (text === "noa" || text.includes("notice of amendment")) return "noa";
  return null;
}

export function parseResolutionKind(value: string | null | undefined): ResolutionKind {
  const text = (value ?? "").trim().toLowerCase();
  return (RESOLUTION_KINDS as readonly string[]).includes(text) ? (text as ResolutionKind) : "nopv";
}

/** Stored resolution type first, then the latest order type the case page names. */
export function namedResolutionOrder(record: Pick<ResolutionCase, "resolution_type" | "latest_order_type">): string | null {
  const stored = (record.resolution_type ?? "").trim();
  if (stored) return stored;
  const latest = (record.latest_order_type ?? "").trim();
  return latest || null;
}

export function isExplicitWithdrawal(
  record: Pick<ResolutionCase, "penalty_withdrawn_date" | "resolution_type" | "latest_order_type">,
): boolean {
  if (record.penalty_withdrawn_date) return true;
  return /withdraw/i.test(namedResolutionOrder(record) ?? "");
}

export function isConsentOrderName(value: string | null | undefined): boolean {
  const text = (value ?? "").trim().toLowerCase();
  if (!text) return false;
  return (
    text.includes("consent agreement") ||
    text.includes("consent order") ||
    text.includes("compromise agreement")
  );
}

export function isClosedResolutionCase(record: Pick<ResolutionCase, "closed_date" | "status">): boolean {
  return Boolean(record.closed_date) || /^closed$/i.test(record.status ?? "");
}

function isCaoInitiatingOrder(name: string | null): boolean {
  return /^corrective action order$/i.test(name ?? "");
}

function isFinalOrderName(name: string | null): boolean {
  return /final order/i.test(name ?? "");
}

function isReconsiderationName(name: string | null): boolean {
  return /reconsider/i.test(name ?? "");
}

function isDirectingAmendmentName(name: string | null): boolean {
  return /order directing amendment/i.test(name ?? "");
}

function isDecisionOnCaoName(name: string | null): boolean {
  return /decision on cao/i.test(name ?? "");
}

function isSafetyOrderName(name: string | null): boolean {
  return /^safety order$/i.test(name ?? "");
}

/**
 * Classify one enforcement case. Later stored orders win because the site
 * keeps the latest order type. Withdrawal wins over any order name.
 */
export function classifyCaseResolution(record: ResolutionCase): ClassifiedResolution | null {
  const kind = resolutionKindFromCaseType(record.case_type);
  if (!kind) return null;
  const orderName = namedResolutionOrder(record);
  if (isExplicitWithdrawal(record)) {
    return { kind, bucket: kind === "nopv" ? "other" : "withdrawn", resolved: true, orderName };
  }

  if (kind === "nopv") {
    if (isConsentOrderName(orderName)) return { kind, bucket: "consent", resolved: true, orderName };
    if (isFinalOrderName(orderName) || isReconsiderationName(orderName)) {
      return { kind, bucket: "final_order", resolved: true, orderName };
    }
    if (orderName) return { kind, bucket: "other", resolved: true, orderName };
    if (isClosedResolutionCase(record)) return { kind, bucket: "other", resolved: true, orderName };
    return { kind, bucket: "open", resolved: false, orderName };
  }

  if (kind === "cao") {
    if (isConsentOrderName(orderName)) return { kind, bucket: "consent", resolved: true, orderName };
    if (isDecisionOnCaoName(orderName)) return { kind, bucket: "decision_on_cao", resolved: true, orderName };
    if (isFinalOrderName(orderName)) return { kind, bucket: "final_order", resolved: true, orderName };
    if (isReconsiderationName(orderName)) return { kind, bucket: "reconsideration", resolved: true, orderName };
    if (orderName && !isCaoInitiatingOrder(orderName)) return { kind, bucket: "other", resolved: true, orderName };
    if (isClosedResolutionCase(record)) return { kind, bucket: "closed_or_lifted", resolved: true, orderName };
    return { kind, bucket: "open", resolved: false, orderName };
  }

  if (kind === "nopso") {
    if (isConsentOrderName(orderName)) return { kind, bucket: "consent", resolved: true, orderName };
    if (isSafetyOrderName(orderName)) return { kind, bucket: "safety_order", resolved: true, orderName };
    if (orderName) return { kind, bucket: "other", resolved: true, orderName };
    if (isClosedResolutionCase(record)) return { kind, bucket: "other", resolved: true, orderName };
    return { kind, bucket: "open", resolved: false, orderName };
  }

  if (isConsentOrderName(orderName)) return { kind, bucket: "consent", resolved: true, orderName };
  if (isDirectingAmendmentName(orderName)) return { kind, bucket: "directing_amendment", resolved: true, orderName };
  if (isFinalOrderName(orderName)) return { kind, bucket: "final_order", resolved: true, orderName };
  if (isReconsiderationName(orderName)) return { kind, bucket: "reconsideration", resolved: true, orderName };
  if (orderName) return { kind, bucket: "other", resolved: true, orderName };
  if (isClosedResolutionCase(record)) return { kind, bucket: "closed_no_order", resolved: true, orderName };
  return { kind, bucket: "open", resolved: false, orderName };
}

export function formatSharePercent(part: number, whole: number): string | null {
  if (!(whole > 0) || !Number.isFinite(part) || !Number.isFinite(whole)) return null;
  const pct = Math.round((part / whole) * 1000) / 10;
  const text = pct.toFixed(1);
  return `${text.endsWith(".0") ? text.slice(0, -2) : text}%`;
}

export function resolutionPeriodId(date: string | null | undefined): ResolutionPeriodId | null {
  const year = openedYear(date);
  if (year == null) return null;
  const period = RESOLUTION_PERIODS.find((item) => year >= item.from && year <= item.to);
  return period?.id ?? null;
}

export function filingsSearchHref(input: {
  query?: string;
  region?: string | null;
  year?: string | null;
  company?: string | null;
}): string {
  const params = new URLSearchParams();
  params.set("type", "enforcement");
  if (input.query) params.set("q", input.query);
  if (input.region) params.set("loc", input.region);
  if (input.year) params.set("year", input.year);
  if (input.company) params.set("company", input.company);
  return `/?${params.toString()}`;
}

export function filterResolutionCases(
  records: ResolutionCase[],
  input: {
    kind?: ResolutionKind | null;
    opids?: string[] | null;
    yearFrom?: number | null;
    yearTo?: number | null;
    year?: string | null;
    system?: string | null;
    state?: string | null;
  } = {},
): ResolutionCase[] {
  return records.filter((record) => {
    const kind = resolutionKindFromCaseType(record.case_type);
    if (!kind) return false;
    if (input.kind && kind !== input.kind) return false;
    if (input.opids && !input.opids.includes(record.opid)) return false;
    if (input.system && (record.system_type ?? "") !== input.system) return false;
    if (input.state && (record.state ?? "") !== input.state) return false;
    const year = openedYear(record.date);
    if (input.year) {
      if (year == null || String(year) !== input.year) return false;
    }
    if (input.yearFrom != null || input.yearTo != null) {
      if (year == null) return false;
      if (input.yearFrom != null && year < input.yearFrom) return false;
      if (input.yearTo != null && year > input.yearTo) return false;
    }
    return true;
  });
}

export function buildResolutionSnapshot(
  records: ResolutionCase[],
  kind: ResolutionKind,
  options: { linkQuery?: boolean; company?: string | null } = {},
): ResolutionSnapshot {
  const meta = RESOLUTION_KIND_META[kind];
  const rows = filterResolutionCases(records, { kind });
  const classified = rows.map((record) => ({ record, result: classifyCaseResolution(record)! }));
  const resolvedRows = classified.filter((item) => item.result.resolved);
  const open = classified.length - resolvedRows.length;
  const linkQuery = options.linkQuery !== false;
  const search = (region?: string | null) =>
    linkQuery ? filingsSearchHref({ query: meta.searchQuery, region, company: options.company }) : null;

  const categories = meta.categories
    .map((category) => {
      const cases = resolvedRows.filter((item) => item.result.bucket === category.key).length;
      return {
        key: category.key,
        label: category.label,
        shortLabel: category.shortLabel,
        cases,
        percent: formatSharePercent(cases, resolvedRows.length),
        href: cases > 0 ? search() : null,
      };
    })
    .filter((category) => category.cases > 0 || kind === "nopv");

  const otherDetail =
    kind === "nopv"
      ? {
          withdrawn: resolvedRows.filter((item) => isExplicitWithdrawal(item.record)).length,
          otherOrder: resolvedRows.filter(
            (item) => item.result.bucket === "other" && !isExplicitWithdrawal(item.record) && Boolean(item.result.orderName),
          ).length,
          closedNoOrder: resolvedRows.filter(
            (item) => item.result.bucket === "other" && !isExplicitWithdrawal(item.record) && !item.result.orderName,
          ).length,
        }
      : null;

  let omittedUndated = 0;
  const periods = RESOLUTION_PERIODS.map((period) => {
    const inPeriod = classified.filter((item) => resolutionPeriodId(item.record.date) === period.id);
    const resolvedInPeriod = inPeriod.filter((item) => item.result.resolved);
    const openInPeriod = inPeriod.length - resolvedInPeriod.length;
    return {
      id: period.id,
      label: period.label,
      resolved: resolvedInPeriod.length,
      open: openInPeriod,
      counts: meta.categories.map(
        (category) => resolvedInPeriod.filter((item) => item.result.bucket === category.key).length,
      ),
      incomplete: openInPeriod > 0,
    };
  }).filter((period) => period.resolved > 0 || period.open > 0);

  for (const item of classified) {
    if (openedYear(item.record.date) == null) omittedUndated += 1;
  }

  const regionNames = [...new Set(classified.map((item) => item.record.region?.trim() || ""))];
  const regions = regionNames
    .map((name) => {
      const inRegion = classified.filter((item) => (item.record.region?.trim() || "") === name);
      const resolvedInRegion = inRegion.filter((item) => item.result.resolved);
      const regionLabel = name || "Region not in the source";
      return {
        region: regionLabel,
        resolved: resolvedInRegion.length,
        open: inRegion.length - resolvedInRegion.length,
        href: name ? search(name) : null,
        counts: meta.categories.map((category) => {
          const cases = resolvedInRegion.filter((item) => item.result.bucket === category.key).length;
          return {
            key: category.key,
            label: category.label,
            shortLabel: category.shortLabel,
            cases,
            percent: formatSharePercent(cases, resolvedInRegion.length),
            href: cases > 0 && name ? search(name) : null,
          };
        }),
      };
    })
    .sort(compareRegionNames);

  return {
    kind,
    meta,
    total: classified.length,
    resolved: resolvedRows.length,
    open,
    categories,
    otherDetail,
    periods,
    regions,
    omittedUndated,
  };
}

export function buildResolutionSnapshots(
  records: ResolutionCase[],
  options: { linkQuery?: boolean; company?: string | null } = {},
): ResolutionSnapshot[] {
  return RESOLUTION_KINDS.map((kind) => buildResolutionSnapshot(records, kind, options)).filter((snapshot) => snapshot.total > 0);
}

export function operatorResolutionLines(
  records: ResolutionCase[],
  hrefFor: (kind: ResolutionKind) => string,
): OperatorResolutionLine[] {
  return RESOLUTION_KINDS.flatMap((kind) => {
    const snapshot = buildResolutionSnapshot(records, kind, { linkQuery: false });
    if (snapshot.total === 0) return [];
    return [
      {
        kind,
        shortLabel: snapshot.meta.shortLabel,
        total: snapshot.total,
        resolved: snapshot.resolved,
        open: snapshot.open,
        parts: snapshot.categories.filter((category) => category.cases > 0).map((category) => ({
          label: category.shortLabel,
          cases: category.cases,
        })),
        href: hrefFor(kind),
      },
    ];
  });
}

export function formatOperatorResolutionLine(line: OperatorResolutionLine): string {
  const parts = line.parts.map((part) => `${part.cases} ${part.label}`);
  const resolved = line.resolved === 1 ? "1 resolved" : `${line.resolved} resolved`;
  const open = line.open === 1 ? "1 still open" : `${line.open} still open`;
  const detail = parts.length > 0 ? `: ${parts.join(", ")}` : "";
  return `${line.shortLabel} ${resolved}${detail} · ${open}`;
}

function compareRegionNames(a: { region: string }, b: { region: string }): number {
  const ai = REGION_ORDER.indexOf(a.region as (typeof REGION_ORDER)[number]);
  const bi = REGION_ORDER.indexOf(b.region as (typeof REGION_ORDER)[number]);
  if (ai !== -1 || bi !== -1) return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  if (a.region === "Region not in the source") return 1;
  if (b.region === "Region not in the source") return -1;
  return a.region.localeCompare(b.region);
}

export function nopvOtherBreakdown(detail: { withdrawn: number; otherOrder: number; closedNoOrder: number }): string {
  const parts = [
    `${detail.withdrawn} withdrawn`,
    `${detail.otherOrder} other order`,
    `${detail.closedNoOrder} closed with no order`,
  ];
  return parts.join(", ");
}
