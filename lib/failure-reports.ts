import {
  catalogMatchesQuery,
  catalogRecord,
  catalogRequireDate,
  catalogRequireHttpsUrl,
  catalogRequireString,
  catalogResultLabel,
  catalogStringList,
  normalizeCatalogSearch,
  paginateCatalog,
  type CatalogWindow,
} from "@/lib/catalog";

export const FAILURE_REPORTS_PATH = "/failure-reports";
export const FAILURE_REPORT_LISTING_URL =
  "https://www.phmsa.dot.gov/safety-reports/pipeline-failure-investigation-reports";
export const FAILURE_REPORT_PAGE_SIZE = 25;

export type FailureReportSort = "newest" | "oldest" | "operator";
export type FailureReportMatchFilter = "all" | "enforcement" | "incident" | "unmatched";

export type FailureReport = {
  id: string;
  operator: string;
  operatorId: string | null;
  systemType: string;
  apparentCause: string | null;
  state: string;
  failureDate: string;
  postedDate: string;
  title: string;
  reportPageUrl: string;
  reportPageTitle: string;
  pdfUrl: string;
  pdfFileName: string;
  pdfSize: string | null;
  enforcementIds: string[];
  incidentIds: string[];
  foiaDocumentId: string | null;
  notes: string[];
};

export type FailureReportFilters = {
  q?: string;
  state?: string;
  systemType?: string;
  fromYear?: number | null;
  toYear?: number | null;
  match?: FailureReportMatchFilter;
  sort?: FailureReportSort;
};

const LABEL = "Failure investigation report";
const searchBlobs = new WeakMap<FailureReport, string>();

export function loadFailureReports(value: unknown): FailureReport[] {
  if (!Array.isArray(value)) throw new Error("Failure investigation report catalog is not a list.");
  const seen = new Set<string>();
  const reports = value.map((item, index) => parseReport(item, index, seen));
  reports.sort((left, right) => compareFailureReports(left, right, "newest"));
  return reports;
}

export function failureReportsForRecord(
  reports: readonly FailureReport[],
  recordId: string,
  shownFoiaIds: readonly string[] = [],
): FailureReport[] {
  const shown = new Set(shownFoiaIds);
  return reports.filter((report) => {
    if (report.foiaDocumentId && shown.has(report.foiaDocumentId)) return false;
    return report.enforcementIds.includes(recordId) || report.incidentIds.includes(recordId);
  });
}

export function failureReportStates(reports: readonly FailureReport[]): string[] {
  return [...new Set(reports.map((report) => report.state))].sort((a, b) => a.localeCompare(b));
}

export function failureReportSystemTypes(reports: readonly FailureReport[]): string[] {
  return [...new Set(reports.map((report) => report.systemType))].sort((a, b) => a.localeCompare(b));
}

export function failureReportYears(reports: readonly FailureReport[]): number[] {
  return [...new Set(reports.map((report) => Number(report.failureDate.slice(0, 4))))].sort((a, b) => b - a);
}

export function failureReportResultLabel(from: number, to: number, filtered: number, catalog: number): string {
  return catalogResultLabel(from, to, filtered, catalog, "report", "reports");
}

export function paginateFailureReports<T>(
  items: readonly T[],
  page: number,
  pageSize = FAILURE_REPORT_PAGE_SIZE,
): CatalogWindow<T> {
  return paginateCatalog(items, page, pageSize);
}

export function filterFailureReports(
  reports: readonly FailureReport[],
  filters: FailureReportFilters = {},
): FailureReport[] {
  const query = filters.q ?? "";
  const state = filters.state ?? "";
  const systemType = filters.systemType ?? "";
  let fromYear = filters.fromYear ?? null;
  let toYear = filters.toYear ?? null;
  if (fromYear != null && toYear != null && fromYear > toYear) {
    const swap = fromYear;
    fromYear = toYear;
    toYear = swap;
  }
  const match = filters.match ?? "all";
  const sort = filters.sort ?? "newest";
  const matched = reports.filter((report) => {
    if (state && report.state !== state) return false;
    if (systemType && report.systemType !== systemType) return false;
    const year = Number(report.failureDate.slice(0, 4));
    if (fromYear != null && year < fromYear) return false;
    if (toYear != null && year > toYear) return false;
    if (match === "enforcement" && report.enforcementIds.length === 0) return false;
    if (match === "incident" && report.incidentIds.length === 0) return false;
    if (match === "unmatched" && (report.enforcementIds.length > 0 || report.incidentIds.length > 0)) return false;
    return catalogMatchesQuery(searchBlob(report), query);
  });
  return matched.sort((left, right) => compareFailureReports(left, right, sort));
}

export function compareFailureReports(left: FailureReport, right: FailureReport, sort: FailureReportSort): number {
  if (sort === "operator") {
    const byOperator = left.operator.localeCompare(right.operator);
    if (byOperator !== 0) return byOperator;
  }
  const leftDate = sort === "oldest" ? left.failureDate : right.failureDate;
  const rightDate = sort === "oldest" ? right.failureDate : left.failureDate;
  if (sort !== "operator") {
    const byDate = leftDate.localeCompare(rightDate);
    if (byDate !== 0) return byDate;
  } else {
    const byDate = right.failureDate.localeCompare(left.failureDate);
    if (byDate !== 0) return byDate;
  }
  return left.id.localeCompare(right.id);
}

function searchBlob(report: FailureReport): string {
  const cached = searchBlobs.get(report);
  if (cached) return cached;
  const blob = normalizeCatalogSearch(
    [
      report.id,
      report.operator,
      report.operatorId ?? "",
      report.systemType,
      report.apparentCause ?? "",
      report.state,
      report.failureDate,
      report.postedDate,
      report.title,
      report.reportPageTitle,
      report.pdfFileName,
      ...report.enforcementIds,
      ...report.incidentIds,
      ...report.notes,
    ].join(" "),
  );
  searchBlobs.set(report, blob);
  return blob;
}

function parseReport(value: unknown, index: number, seen: Set<string>): FailureReport {
  const row = catalogRecord(value, LABEL, index);
  const id = catalogRequireString(row, "id", LABEL, index);
  if (seen.has(id)) throw new Error(`Duplicate failure investigation report ${id}.`);
  seen.add(id);
  const operator = catalogRequireString(row, "operator", LABEL, index);
  const pdfUrl = catalogRequireHttpsUrl(row, "pdfUrl", LABEL, index);
  const reportPageUrl = catalogRequireHttpsUrl(row, "reportPageUrl", LABEL, index);
  assertPhmsaUrl(pdfUrl, index);
  assertPhmsaUrl(reportPageUrl, index);
  return {
    id,
    operator,
    operatorId: optionalString(row, "operatorId", index),
    systemType: catalogRequireString(row, "systemType", LABEL, index),
    apparentCause: optionalString(row, "apparentCause", index),
    state: catalogRequireString(row, "state", LABEL, index),
    failureDate: catalogRequireDate(row, "failureDate", LABEL, index),
    postedDate: catalogRequireDate(row, "postedDate", LABEL, index),
    title: catalogRequireString(row, "title", LABEL, index),
    reportPageUrl,
    reportPageTitle: catalogRequireString(row, "reportPageTitle", LABEL, index),
    pdfUrl,
    pdfFileName: catalogRequireString(row, "pdfFileName", LABEL, index),
    pdfSize: optionalString(row, "pdfSize", index),
    enforcementIds: catalogStringList(row, "enforcementIds", LABEL, index),
    incidentIds: catalogStringList(row, "incidentIds", LABEL, index),
    foiaDocumentId: optionalString(row, "foiaDocumentId", index),
    notes: catalogStringList(row, "notes", LABEL, index),
  };
}

function optionalString(row: Record<string, unknown>, key: string, index: number): string | null {
  if (row[key] == null) return null;
  return catalogRequireString(row, key, LABEL, index);
}

function assertPhmsaUrl(url: string, index: number): void {
  const host = new URL(url).hostname.toLowerCase();
  if (host !== "www.phmsa.dot.gov" && host !== "phmsa.dot.gov") {
    throw new Error(`${LABEL} ${index} is not a PHMSA URL.`);
  }
}
