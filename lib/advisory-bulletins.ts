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
import { cfrCitationText, displayCfrSections, sectionSlugFromCfr } from "@/lib/cfr";

/**
 * One issued PHMSA (or earlier RSPA) pipeline advisory bulletin.
 * Corrections and rescissions are nested on the parent. They are not separate rows.
 */
export type AdvisoryBulletinStatus = {
  kind: "corrected" | "rescinded";
  date: string;
  documentNumber: string;
  frCitation: string;
  pdfUrl: string;
  federalRegisterUrl: string;
  note: string;
};

export type AdvisoryBulletinRelation = {
  kind: "updates" | "updated_by";
  documentNumber: string;
  adbNumber: string;
  date: string;
};

/** Another bulletin printed with the same ADB number. */
export type AdvisoryBulletinSameNumber = {
  documentNumber: string;
  date: string;
};

export type AdvisoryBulletin = {
  documentNumber: string;
  adbNumber: string;
  title: string;
  date: string;
  frCitation: string;
  docketNumbers: string[];
  summary: string;
  cfrParts: number[];
  cfrSections: string[];
  pdfUrl: string;
  federalRegisterUrl: string;
  /** Set only when the PHMSA detail page is known to load. */
  phmsaUrl?: string;
  status?: AdvisoryBulletinStatus;
  relation?: AdvisoryBulletinRelation;
  sameNumberAs?: AdvisoryBulletinSameNumber;
};

export type AdvisoryBulletinSort = "newest" | "oldest";

export type AdvisoryBulletinFilters = {
  q?: string;
  part?: number | null;
  fromYear?: number | null;
  toYear?: number | null;
  sort?: AdvisoryBulletinSort;
};

export type CitedCfrLink = {
  section: string;
  href: string;
  label: string;
};

const BULLETIN = "Advisory bulletin";
const searchBlobs = new WeakMap<AdvisoryBulletin, string>();

export function bulletinAnchor(documentNumber: string): string {
  return `bulletin-${documentNumber}`;
}

/** Same path `cfrHref` builds in `lib/records.ts`, without pulling that module into the browser bundle. */
export function advisoryCfrHref(section: string): string {
  return `/cfr/${sectionSlugFromCfr(section)}`;
}

/**
 * Section chips, plus a part chip when the bulletin cites that part and no section of it.
 * Labels stay on the citation. Short eCFR subjects are not used here.
 */
export function citedCfrLinks(bulletin: Pick<AdvisoryBulletin, "cfrParts" | "cfrSections">): CitedCfrLink[] {
  const sections = displayCfrSections(bulletin.cfrSections);
  const covered = new Set<string>();
  for (const section of sections) {
    const part = section.match(/^(\d+)/)?.[1];
    if (part) covered.add(part);
  }
  const parts = bulletin.cfrParts
    .map((part) => String(part))
    .filter((part) => !covered.has(part))
    .sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));
  return [...sections, ...parts].map((section) => ({
    section,
    href: advisoryCfrHref(section),
    label: cfrCitationText(section),
  }));
}

export function advisoryBulletinYears(bulletins: readonly AdvisoryBulletin[]): number[] {
  const years = new Set<number>();
  for (const bulletin of bulletins) years.add(Number(bulletin.date.slice(0, 4)));
  return [...years].sort((left, right) => right - left);
}

export function advisoryBulletinParts(bulletins: readonly AdvisoryBulletin[]): number[] {
  const parts = new Set<number>();
  for (const bulletin of bulletins) {
    for (const part of bulletin.cfrParts) parts.add(part);
  }
  return [...parts].sort((left, right) => left - right);
}

/** Same page size the bulletin list shows before Previous / Next. The home docket uses 50. */
export const ADVISORY_PAGE_SIZE = 10;

export type AdvisoryBulletinWindow<T> = CatalogWindow<T>;

/** One page of an already filtered list. Page numbers outside the list clamp to the ends. */
export function paginateAdvisoryBulletins<T>(
  items: readonly T[],
  page: number,
  pageSize = ADVISORY_PAGE_SIZE,
): AdvisoryBulletinWindow<T> {
  return paginateCatalog(items, page, pageSize);
}

/**
 * Visible window of the filtered list.
 * With no filter, Y is the whole catalog. With a filter, Y is the match count.
 * An empty match says 0 of the catalog, so the label does not pretend the catalog is empty.
 */
export function advisoryResultLabel(from: number, to: number, filtered: number, catalog: number): string {
  return catalogResultLabel(from, to, filtered, catalog, "bulletin", "bulletins");
}

export function filterAdvisoryBulletins(
  bulletins: readonly AdvisoryBulletin[],
  filters: AdvisoryBulletinFilters = {},
): AdvisoryBulletin[] {
  const query = filters.q ?? "";
  const part = filters.part ?? null;
  let fromYear = filters.fromYear ?? null;
  let toYear = filters.toYear ?? null;
  if (fromYear != null && toYear != null && fromYear > toYear) {
    const swap = fromYear;
    fromYear = toYear;
    toYear = swap;
  }
  const sort = filters.sort ?? "newest";
  const matched = bulletins.filter((bulletin) => {
    if (part != null && !bulletin.cfrParts.includes(part)) return false;
    const year = Number(bulletin.date.slice(0, 4));
    if (fromYear != null && year < fromYear) return false;
    if (toYear != null && year > toYear) return false;
    return catalogMatchesQuery(searchBlob(bulletin), query);
  });
  return matched.sort((left, right) => compareAdvisoryBulletins(left, right, sort));
}

export function loadAdvisoryBulletins(value: unknown): AdvisoryBulletin[] {
  if (!Array.isArray(value)) throw new Error("Advisory bulletin catalog is not a list.");
  const seen = new Set<string>();
  const bulletins = value.map((item, index) => parseBulletin(item, index, seen));
  bulletins.sort((left, right) => compareAdvisoryBulletins(left, right, "newest"));
  return bulletins;
}

function parseBulletin(value: unknown, index: number, seen: Set<string>): AdvisoryBulletin {
  const row = catalogRecord(value, BULLETIN, index);
  const documentNumber = catalogRequireString(row, "documentNumber", BULLETIN, index);
  if (seen.has(documentNumber)) throw new Error(`Duplicate advisory bulletin ${documentNumber}.`);
  seen.add(documentNumber);
  const bulletin: AdvisoryBulletin = {
    documentNumber,
    adbNumber: catalogRequireString(row, "adbNumber", BULLETIN, index),
    title: catalogRequireString(row, "title", BULLETIN, index),
    date: catalogRequireDate(row, "date", BULLETIN, index),
    frCitation: catalogRequireString(row, "frCitation", BULLETIN, index),
    docketNumbers: catalogStringList(row, "docketNumbers", BULLETIN, index),
    summary: catalogRequireString(row, "summary", BULLETIN, index),
    cfrParts: partList(row, index),
    cfrSections: catalogStringList(row, "cfrSections", BULLETIN, index),
    pdfUrl: catalogRequireHttpsUrl(row, "pdfUrl", BULLETIN, index),
    federalRegisterUrl: catalogRequireHttpsUrl(row, "federalRegisterUrl", BULLETIN, index),
  };
  const phmsaUrl = optionalUrl(row, "phmsaUrl", index);
  if (phmsaUrl) bulletin.phmsaUrl = phmsaUrl;
  const status = parseStatus(row.status, index);
  if (status) bulletin.status = status;
  const relation = parseRelation(row.relation, index);
  if (relation) bulletin.relation = relation;
  const sameNumberAs = parseSameNumber(row.sameNumberAs, index);
  if (sameNumberAs) bulletin.sameNumberAs = sameNumberAs;
  return bulletin;
}

function parseStatus(value: unknown, index: number): AdvisoryBulletinStatus | undefined {
  if (value == null) return undefined;
  const row = catalogRecord(value, BULLETIN, index);
  const kind = catalogRequireString(row, "kind", BULLETIN, index);
  if (kind !== "corrected" && kind !== "rescinded") {
    throw new Error(`Advisory bulletin ${index} has an unknown status.`);
  }
  return {
    kind,
    date: catalogRequireDate(row, "date", BULLETIN, index),
    documentNumber: catalogRequireString(row, "documentNumber", BULLETIN, index),
    frCitation: catalogRequireString(row, "frCitation", BULLETIN, index),
    pdfUrl: catalogRequireHttpsUrl(row, "pdfUrl", BULLETIN, index),
    federalRegisterUrl: catalogRequireHttpsUrl(row, "federalRegisterUrl", BULLETIN, index),
    note: catalogRequireString(row, "note", BULLETIN, index),
  };
}

function parseRelation(value: unknown, index: number): AdvisoryBulletinRelation | undefined {
  if (value == null) return undefined;
  const row = catalogRecord(value, BULLETIN, index);
  const kind = catalogRequireString(row, "kind", BULLETIN, index);
  if (kind !== "updates" && kind !== "updated_by") {
    throw new Error(`Advisory bulletin ${index} has an unknown relation.`);
  }
  return {
    kind,
    documentNumber: catalogRequireString(row, "documentNumber", BULLETIN, index),
    adbNumber: catalogRequireString(row, "adbNumber", BULLETIN, index),
    date: catalogRequireDate(row, "date", BULLETIN, index),
  };
}

function parseSameNumber(value: unknown, index: number): AdvisoryBulletinSameNumber | undefined {
  if (value == null) return undefined;
  const row = catalogRecord(value, BULLETIN, index);
  return {
    documentNumber: catalogRequireString(row, "documentNumber", BULLETIN, index),
    date: catalogRequireDate(row, "date", BULLETIN, index),
  };
}

function optionalUrl(row: Record<string, unknown>, key: string, index: number): string | undefined {
  if (!(key in row) || row[key] == null) return undefined;
  return catalogRequireHttpsUrl(row, key, BULLETIN, index);
}

function partList(row: Record<string, unknown>, index: number): number[] {
  const value = row.cfrParts;
  if (!Array.isArray(value) || value.some((item) => typeof item !== "number" || !Number.isInteger(item) || item < 1)) {
    throw new Error(`Advisory bulletin ${index} has invalid cfrParts.`);
  }
  return value;
}

function compareAdvisoryBulletins(left: AdvisoryBulletin, right: AdvisoryBulletin, sort: AdvisoryBulletinSort): number {
  const direction = sort === "newest" ? -1 : 1;
  const byDate = left.date < right.date ? -1 : left.date > right.date ? 1 : 0;
  if (byDate !== 0) return byDate * direction;
  const byAdb = left.adbNumber.localeCompare(right.adbNumber, undefined, { numeric: true });
  if (byAdb !== 0) return byAdb * direction;
  return left.documentNumber.localeCompare(right.documentNumber, undefined, { numeric: true }) * direction;
}

function searchBlob(bulletin: AdvisoryBulletin): string {
  const cached = searchBlobs.get(bulletin);
  if (cached) return cached;
  const parts = bulletin.cfrParts.map((part) => `part ${part}`);
  const blob = normalizeCatalogSearch(
    [
      bulletin.documentNumber,
      bulletin.adbNumber,
      bulletin.title,
      bulletin.summary,
      bulletin.frCitation,
      ...bulletin.docketNumbers,
      ...bulletin.cfrSections,
      ...parts,
      bulletin.status?.kind,
      bulletin.status?.documentNumber,
      bulletin.status?.frCitation,
      bulletin.status?.note,
      bulletin.relation?.adbNumber,
      bulletin.relation?.documentNumber,
      bulletin.sameNumberAs?.documentNumber,
    ]
      .filter((item): item is string => typeof item === "string" && item.length > 0)
      .join(" "),
  );
  searchBlobs.set(bulletin, blob);
  return blob;
}
