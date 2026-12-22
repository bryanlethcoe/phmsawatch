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
import { cfrCitationText, displayCfrSections, isPartOnlyCitation, normalizeCfrSection, sectionSlugFromCfr } from "@/lib/cfr";

/**
 * One issued PHMSA Office of Pipeline Safety letter of interpretation.
 * `slug` is the PHMSA URL slug and is the unique route key. Two letters share
 * Ref ID PI-73-012 (`pi-73-012` and `pi-73-012-0`).
 */
export type PipelineInterpretation = {
  slug: string;
  ref_id: string;
  date: string;
  company: string | null;
  state: string | null;
  country: string | null;
  cfr_sections: string[];
  withdrawn: boolean;
  supersedes_prior_letter: boolean;
  summary: string;
  response_text: string;
  url: string;
  pdf_url: string;
};

/** Catalog row. Full letter text stays on the server. */
export type InterpretationIndexItem = {
  slug: string;
  ref_id: string;
  date: string;
  company: string | null;
  state: string | null;
  cfr_sections: string[];
  withdrawn: boolean;
  supersedes_prior_letter: boolean;
  summary: string;
  url: string;
  pdf_url: string;
};

export type InterpretationSort = "newest" | "oldest";

export type InterpretationWithdrawnFilter = "all" | "current" | "withdrawn";

export type InterpretationFilters = {
  q?: string;
  cfr?: string;
  decade?: string | null;
  year?: number | null;
  state?: string | null;
  withdrawn?: InterpretationWithdrawnFilter;
  sort?: InterpretationSort;
};

export type CitedCfrLink = {
  section: string;
  href: string;
  label: string;
};

export const INTERPRETATION_DISCLAIMER =
  "PHMSA letters of interpretation are issued to help a specific requestor understand how to comply with pipeline safety regulations. They are not generally applicable, and they do not create legally enforceable rights or obligations.";

export const INTERPRETATION_INDEX_URL = "https://www.phmsa.dot.gov/regulations/title49/b/2/1";
export const PENDING_INTERPRETATIONS_URL =
  "https://www.phmsa.dot.gov/standards-rulemaking/pipeline/interpretations/pending-pipeline-interpretations";

export const INTERPRETATION_PAGE_SIZE = 20;
export const INTERPRETATION_SUMMARY_LIMIT = 240;

const SLUG = /^[a-z0-9][a-z0-9-]{1,40}$/;
const searchBlobs = new WeakMap<InterpretationIndexItem, string>();

export function interpretationHref(slug: string): string {
  return `/interpretations/${slug}`;
}

export function interpretationCfrHref(section: string): string {
  return `/cfr/${sectionSlugFromCfr(section)}`;
}

/**
 * Rebuild a pipeline citation from a CFR slug when the enforcement index
 * has no page for it. Interpretation tags are bare parts or sections, such
 * as `192` and `192.753`, so `192-753` maps back cleanly.
 */
export function interpretationCfrSectionFromSlug(slug: string): string | null {
  const clean = sectionSlugFromCfr(slug);
  if (/^\d+$/.test(clean)) return clean;
  const match = clean.match(/^(\d+)-(\d+)$/);
  if (!match) return null;
  return `${match[1]}.${match[2]}`;
}

export function isInterpretationSlug(value: string): boolean {
  return SLUG.test(value);
}

export function interpretationSlugFromUrl(url: string): string {
  const path = new URL(url).pathname.replace(/\/+$/, "");
  return path.split("/").pop() ?? "";
}

export function interpretationSummarySnippet(summary: string, limit = INTERPRETATION_SUMMARY_LIMIT): string {
  const clean = summary.replace(/\s+/g, " ").trim();
  if (clean.length <= limit) return clean;
  const cut = clean.slice(0, limit).replace(/\s+\S*$/, "").replace(/[.,;:]+$/, "");
  return `${cut}…`;
}

export function citedInterpretationCfrLinks(sections: readonly string[]): CitedCfrLink[] {
  return displayCfrSections(sections).map((section) => ({
    section,
    href: interpretationCfrHref(section),
    label: cfrCitationText(section),
  }));
}

export function interpretationYears(items: readonly InterpretationIndexItem[]): number[] {
  const years = new Set<number>();
  for (const item of items) years.add(Number(item.date.slice(0, 4)));
  return [...years].sort((left, right) => right - left);
}

export function interpretationDecades(items: readonly InterpretationIndexItem[]): string[] {
  const decades = new Set<string>();
  for (const item of items) decades.add(decadeLabel(item.date));
  return [...decades].sort((left, right) => right.localeCompare(left, undefined, { numeric: true }));
}

export function interpretationStates(items: readonly InterpretationIndexItem[]): string[] {
  const states = new Set<string>();
  for (const item of items) {
    if (item.state) states.add(item.state);
  }
  return [...states].sort((left, right) => left.localeCompare(right));
}

export type InterpretationWindow<T> = CatalogWindow<T>;

export function paginateInterpretations<T>(
  items: readonly T[],
  page: number,
  pageSize = INTERPRETATION_PAGE_SIZE,
): InterpretationWindow<T> {
  return paginateCatalog(items, page, pageSize);
}

export function interpretationResultLabel(from: number, to: number, filtered: number, catalog: number): string {
  return catalogResultLabel(from, to, filtered, catalog, "letter", "letters");
}

export function filterInterpretations(
  items: readonly InterpretationIndexItem[],
  filters: InterpretationFilters = {},
): InterpretationIndexItem[] {
  const query = filters.q ?? "";
  const cfr = (filters.cfr ?? "").trim();
  const decade = filters.decade?.trim() || null;
  const year = filters.year ?? null;
  const state = filters.state?.trim() || null;
  const withdrawn = filters.withdrawn ?? "all";
  const sort = filters.sort ?? "newest";
  const matched = items.filter((item) => {
    if (withdrawn === "current" && item.withdrawn) return false;
    if (withdrawn === "withdrawn" && !item.withdrawn) return false;
    if (state && item.state !== state) return false;
    if (year != null && Number(item.date.slice(0, 4)) !== year) return false;
    if (decade && decadeLabel(item.date) !== decade) return false;
    if (cfr && !item.cfr_sections.some((section) => citationMatchesQuery(section, cfr))) return false;
    return catalogMatchesQuery(searchBlob(item), query);
  });
  return matched.sort((left, right) => compareInterpretations(left, right, sort));
}

/**
 * Letters that belong on a CFR section page.
 * A paragraph page such as 192.605(a) includes letters tagged 192.605.
 * A part page includes letters tagged to that part or any of its sections.
 * Part-only tags stay on the part page.
 */
export function interpretationsForCfrSection(
  items: readonly InterpretationIndexItem[],
  section: string,
): InterpretationIndexItem[] {
  const page = normalizeCfrSection(section);
  if (!page) return [];
  return items
    .filter((item) => item.cfr_sections.some((citation) => citationBelongsOnSectionPage(citation, page)))
    .sort((left, right) => compareInterpretations(left, right, "newest"));
}

export function loadInterpretationIndex(value: unknown): InterpretationIndexItem[] {
  if (!Array.isArray(value)) throw new Error("Interpretation index is not a list.");
  const seen = new Set<string>();
  const items = value.map((item, index) => parseIndexItem(item, index, seen));
  items.sort((left, right) => compareInterpretations(left, right, "newest"));
  return items;
}

export function loadPipelineInterpretations(value: unknown): PipelineInterpretation[] {
  if (!Array.isArray(value)) throw new Error("Interpretation catalog is not a list.");
  const seen = new Set<string>();
  const items = value.map((item, index) => parseInterpretation(item, index, seen));
  items.sort((left, right) => compareInterpretations(left, right, "newest"));
  return items;
}

export function interpretationIndexFromRecords(records: readonly PipelineInterpretation[]): InterpretationIndexItem[] {
  return records.map((record) => ({
    slug: record.slug,
    ref_id: record.ref_id,
    date: record.date,
    company: record.company,
    state: record.state,
    cfr_sections: record.cfr_sections,
    withdrawn: record.withdrawn,
    supersedes_prior_letter: record.supersedes_prior_letter,
    summary: interpretationSummarySnippet(record.summary),
    url: record.url,
    pdf_url: record.pdf_url,
  }));
}

function parseIndexItem(value: unknown, index: number, seen: Set<string>): InterpretationIndexItem {
  const row = catalogRecord(value, "Interpretation index", index);
  if ("response_text" in row) throw new Error(`Interpretation index ${index} includes letter text.`);
  const item = parseShared(row, index, seen, "Interpretation index");
  return {
    slug: item.slug,
    ref_id: item.ref_id,
    date: item.date,
    company: item.company,
    state: item.state,
    cfr_sections: item.cfr_sections,
    withdrawn: item.withdrawn,
    supersedes_prior_letter: item.supersedes_prior_letter,
    summary: catalogRequireString(row, "summary", "Interpretation index", index),
    url: item.url,
    pdf_url: item.pdf_url,
  };
}

function parseInterpretation(value: unknown, index: number, seen: Set<string>): PipelineInterpretation {
  const row = catalogRecord(value, "Interpretation", index);
  const item = parseShared(row, index, seen, "Interpretation");
  return {
    ...item,
    country: optionalString(row, "country", index, "Interpretation"),
    summary: catalogRequireString(row, "summary", "Interpretation", index),
    response_text: catalogRequireString(row, "response_text", "Interpretation", index),
  };
}

function parseShared(
  row: Record<string, unknown>,
  index: number,
  seen: Set<string>,
  label: string,
): Omit<PipelineInterpretation, "country" | "summary" | "response_text"> {
  const url = catalogRequireHttpsUrl(row, "url", label, index);
  const slug = interpretationSlugFromUrl(url);
  if (!isInterpretationSlug(slug)) throw new Error(`${label} ${index} has a bad URL slug.`);
  if (seen.has(slug)) throw new Error(`Duplicate interpretation slug ${slug}.`);
  seen.add(slug);
  return {
    slug,
    ref_id: catalogRequireString(row, "ref_id", label, index),
    date: catalogRequireDate(row, "date", label, index),
    company: optionalString(row, "company", index, label),
    state: optionalString(row, "state", index, label),
    cfr_sections: catalogStringList(row, "cfr_sections", label, index),
    withdrawn: requireBoolean(row, "withdrawn", index, label),
    supersedes_prior_letter: optionalBoolean(row, "supersedes_prior_letter", index, label),
    url,
    pdf_url: catalogRequireHttpsUrl(row, "pdf_url", label, index),
  };
}

function citationBelongsOnSectionPage(citation: string, page: string): boolean {
  const cited = normalizeCfrSection(citation);
  if (!cited) return false;
  if (cited === page) return true;
  if (isPartOnlyCitation(page)) {
    const part = page.match(/(\d+)/)?.[1];
    return Boolean(part && (cited === part || cited.startsWith(`${part}.`)));
  }
  if (isPartOnlyCitation(cited)) return false;
  return sectionBase(cited) === sectionBase(page);
}

function citationMatchesQuery(citation: string, query: string): boolean {
  const cited = normalizeCfrSection(citation).toLowerCase();
  const needle = normalizeCfrSection(query.replace(/^§\s*/, "")).toLowerCase();
  if (!cited || !needle) return false;
  if (cited === needle || cited.startsWith(`${needle}.`) || cited.startsWith(`${needle}(`)) return true;
  return sectionBase(cited) === needle;
}

function sectionBase(section: string): string {
  return section.replace(/\(.*$/, "");
}

function decadeLabel(date: string): string {
  const year = Number(date.slice(0, 4));
  return `${Math.floor(year / 10) * 10}s`;
}

function compareInterpretations(
  left: Pick<InterpretationIndexItem, "date" | "ref_id" | "slug">,
  right: Pick<InterpretationIndexItem, "date" | "ref_id" | "slug">,
  sort: InterpretationSort,
): number {
  const direction = sort === "newest" ? -1 : 1;
  const byDate = left.date < right.date ? -1 : left.date > right.date ? 1 : 0;
  if (byDate !== 0) return byDate * direction;
  const byRef = left.ref_id.localeCompare(right.ref_id, undefined, { numeric: true });
  if (byRef !== 0) return byRef * direction;
  return left.slug.localeCompare(right.slug, undefined, { numeric: true }) * direction;
}

function searchBlob(item: InterpretationIndexItem): string {
  const cached = searchBlobs.get(item);
  if (cached) return cached;
  const blob = normalizeCatalogSearch(
    [
      item.slug,
      item.ref_id,
      item.company,
      item.state,
      item.summary,
      item.withdrawn ? "withdrawn" : "",
      item.supersedes_prior_letter ? "supersedes" : "",
      ...item.cfr_sections,
    ]
      .filter((part): part is string => typeof part === "string" && part.length > 0)
      .join(" "),
  );
  searchBlobs.set(item, blob);
  return blob;
}

function optionalString(row: Record<string, unknown>, key: string, index: number, label: string): string | null {
  if (!(key in row) || row[key] == null) return null;
  const value = row[key];
  if (typeof value !== "string") throw new Error(`${label} ${index} has an invalid ${key}.`);
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function requireBoolean(row: Record<string, unknown>, key: string, index: number, label: string): boolean {
  const value = row[key];
  if (typeof value !== "boolean") throw new Error(`${label} ${index} has an invalid ${key}.`);
  return value;
}

function optionalBoolean(row: Record<string, unknown>, key: string, index: number, label: string): boolean {
  if (!(key in row) || row[key] == null) return false;
  return requireBoolean(row, key, index, label);
}

