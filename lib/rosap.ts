import {
  catalogResultLabel,
  paginateCatalog,
  type CatalogWindow,
} from "@/lib/catalog";

export const ROSAP_COLLECTION_URL = "https://rosap.ntl.bts.gov/collection_phmsa";
export const ROSAP_PAGE_SIZE = 25;
export const RESEARCH_PATH = "/research-and-development";

export type RosapProgram = "Pipeline safety R&D" | "Hazardous materials safety" | "Other";
export type RosapSort = "newest" | "oldest" | "title";
export type RosapMatchFilter = "all" | "matched" | "unmatched";

export type RosapProjectLink = {
  prj_pk: number;
  title: string;
  phmsa_project_url: string;
};

export type RosapReport = {
  rosap_id: string;
  rosap_url: string;
  title: string;
  item_type: string;
  published_date: string | null;
  year: number | null;
  authors: string[];
  corporate_authors: string[];
  keywords: string[];
  abstract: string | null;
  pdf_pages: number | null;
  has_full_text: boolean;
  program: string;
  match_status: "matched" | "unmatched";
  pipeline_project: RosapProjectLink | null;
  related_pipeline_projects: RosapProjectLink[];
};

export type RosapGuideLink = {
  label: string;
  url: string;
  note: string;
};

export type RosapGuide = {
  page_title: string;
  intro: string[];
  phmsa_links: RosapGuideLink[];
  rosap_collection: { label: string; url: string };
};

export type RosapListFilters = {
  program?: string;
  itemType?: string;
  fromYear?: number | null;
  toYear?: number | null;
  match?: RosapMatchFilter;
  sort?: RosapSort;
};

export function programLabel(program: string): RosapProgram {
  if (program === "Pipeline safety R&D" || program === "Hazardous materials safety") return program;
  return "Other";
}

export function reportCredit(report: Pick<RosapReport, "authors" | "corporate_authors">): string {
  if (report.authors.length > 0) return report.authors.join("; ");
  if (report.corporate_authors.length > 0) return report.corporate_authors.join("; ");
  return "—";
}

export function rosapItemTypes(reports: readonly RosapReport[]): string[] {
  return [...new Set(reports.map((report) => report.item_type))].sort((a, b) => a.localeCompare(b));
}

export function rosapYears(reports: readonly RosapReport[]): number[] {
  return [...new Set(reports.map((report) => report.year).filter((year): year is number => year != null))].sort(
    (a, b) => b - a,
  );
}

export function rosapPrograms(reports: readonly RosapReport[]): RosapProgram[] {
  const labels = new Set(reports.map((report) => programLabel(report.program)));
  return (["Pipeline safety R&D", "Hazardous materials safety", "Other"] as const).filter((label) => labels.has(label));
}

export function filterRosapReports(reports: readonly RosapReport[], filters: RosapListFilters = {}): RosapReport[] {
  const program = filters.program?.trim() ?? "";
  const itemType = filters.itemType?.trim() ?? "";
  const match = filters.match ?? "all";
  const fromYear = filters.fromYear ?? null;
  const toYear = filters.toYear ?? null;
  const filtered = reports.filter((report) => {
    if (program && programLabel(report.program) !== program) return false;
    if (itemType && report.item_type !== itemType) return false;
    if (match === "matched" && report.match_status !== "matched") return false;
    if (match === "unmatched" && report.match_status !== "unmatched") return false;
    if (fromYear != null && (report.year == null || report.year < fromYear)) return false;
    if (toYear != null && (report.year == null || report.year > toYear)) return false;
    return true;
  });
  const sort = filters.sort ?? "newest";
  return filtered.sort((left, right) => compareReports(left, right, sort));
}

function compareReports(left: RosapReport, right: RosapReport, sort: RosapSort): number {
  if (sort === "title") return left.title.localeCompare(right.title) || left.rosap_id.localeCompare(right.rosap_id);
  const leftDate = left.published_date ?? "";
  const rightDate = right.published_date ?? "";
  const byDate = sort === "oldest" ? leftDate.localeCompare(rightDate) : rightDate.localeCompare(leftDate);
  return byDate || left.rosap_id.localeCompare(right.rosap_id);
}

export function paginateRosapReports(
  reports: readonly RosapReport[],
  page: number,
  pageSize = ROSAP_PAGE_SIZE,
): CatalogWindow<RosapReport> {
  return paginateCatalog(reports, page, pageSize);
}

export function rosapResultLabel(from: number, to: number, filtered: number, catalog: number): string {
  return catalogResultLabel(from, to, filtered, catalog, "record", "records");
}

export function metadataSearchText(report: RosapReport): string {
  return [report.title, report.abstract ?? "", report.keywords.join(" "), report.authors.join(" "), report.corporate_authors.join(" "), report.item_type]
    .filter(Boolean)
    .join("\n");
}
