import { cfrCitationText, displayCfrSections, sectionSlugFromCfr } from "@/lib/cfr";
import { formatNumber } from "@/lib/format";
import { slicePage } from "@/lib/paging";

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

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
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

export type AdvisoryBulletinWindow<T> = {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  from: number;
  to: number;
};

/** One page of an already filtered list. Page numbers outside the list clamp to the ends. */
export function paginateAdvisoryBulletins<T>(
  items: readonly T[],
  page: number,
  pageSize = ADVISORY_PAGE_SIZE,
): AdvisoryBulletinWindow<T> {
  const sliced = slicePage([...items], page, pageSize);
  const from = sliced.total === 0 ? 0 : (sliced.page - 1) * pageSize + 1;
  const to = sliced.total === 0 ? 0 : Math.min(sliced.page * pageSize, sliced.total);
  return { items: sliced.items, page: sliced.page, pageSize, total: sliced.total, from, to };
}

/**
 * Visible window of the filtered list.
 * With no filter, Y is the whole catalog. With a filter, Y is the match count.
 * An empty match says 0 of the catalog, so the label does not pretend the catalog is empty.
 */
export function advisoryResultLabel(from: number, to: number, filtered: number, catalog: number): string {
  const catalogNoun = catalog === 1 ? "bulletin" : "bulletins";
  if (filtered === 0) return `Showing 0 of ${formatNumber(catalog)} ${catalogNoun}`;
  const noun = filtered === 1 ? "bulletin" : "bulletins";
  const range = `${formatNumber(from)}–${formatNumber(to)}`;
  const of = filtered === catalog ? catalog : filtered;
  return `Showing ${range} of ${formatNumber(of)} ${noun}`;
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
    return matchesQuery(searchBlob(bulletin), query);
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
  const row = record(value, index);
  const documentNumber = requireString(row, "documentNumber", index);
  if (seen.has(documentNumber)) throw new Error(`Duplicate advisory bulletin ${documentNumber}.`);
  seen.add(documentNumber);
  const bulletin: AdvisoryBulletin = {
    documentNumber,
    adbNumber: requireString(row, "adbNumber", index),
    title: requireString(row, "title", index),
    date: requireDate(row, "date", index),
    frCitation: requireString(row, "frCitation", index),
    docketNumbers: stringList(row, "docketNumbers", index),
    summary: requireString(row, "summary", index),
    cfrParts: partList(row, index),
    cfrSections: stringList(row, "cfrSections", index),
    pdfUrl: requireUrl(row, "pdfUrl", index),
    federalRegisterUrl: requireUrl(row, "federalRegisterUrl", index),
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
  const row = record(value, index);
  const kind = requireString(row, "kind", index);
  if (kind !== "corrected" && kind !== "rescinded") {
    throw new Error(`Advisory bulletin ${index} has an unknown status.`);
  }
  return {
    kind,
    date: requireDate(row, "date", index),
    documentNumber: requireString(row, "documentNumber", index),
    frCitation: requireString(row, "frCitation", index),
    pdfUrl: requireUrl(row, "pdfUrl", index),
    federalRegisterUrl: requireUrl(row, "federalRegisterUrl", index),
    note: requireString(row, "note", index),
  };
}

function parseRelation(value: unknown, index: number): AdvisoryBulletinRelation | undefined {
  if (value == null) return undefined;
  const row = record(value, index);
  const kind = requireString(row, "kind", index);
  if (kind !== "updates" && kind !== "updated_by") {
    throw new Error(`Advisory bulletin ${index} has an unknown relation.`);
  }
  return {
    kind,
    documentNumber: requireString(row, "documentNumber", index),
    adbNumber: requireString(row, "adbNumber", index),
    date: requireDate(row, "date", index),
  };
}

function parseSameNumber(value: unknown, index: number): AdvisoryBulletinSameNumber | undefined {
  if (value == null) return undefined;
  const row = record(value, index);
  return {
    documentNumber: requireString(row, "documentNumber", index),
    date: requireDate(row, "date", index),
  };
}

function record(value: unknown, index: number): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`Advisory bulletin ${index} is not an object.`);
  }
  return value as Record<string, unknown>;
}

function requireString(row: Record<string, unknown>, key: string, index: number): string {
  const value = row[key];
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`Advisory bulletin ${index} is missing ${key}.`);
  }
  return value;
}

function requireDate(row: Record<string, unknown>, key: string, index: number): string {
  const value = requireString(row, key, index);
  if (!ISO_DATE.test(value)) throw new Error(`Advisory bulletin ${index} has a bad ${key}.`);
  return value;
}

function requireUrl(row: Record<string, unknown>, key: string, index: number): string {
  return httpsUrl(requireString(row, key, index), index, key);
}

function optionalUrl(row: Record<string, unknown>, key: string, index: number): string | undefined {
  if (!(key in row) || row[key] == null) return undefined;
  return httpsUrl(requireString(row, key, index), index, key);
}

function httpsUrl(value: string, index: number, key: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Advisory bulletin ${index} has an invalid ${key}.`);
  }
  if (url.protocol !== "https:") throw new Error(`Advisory bulletin ${index} ${key} is not https.`);
  return value;
}

function stringList(row: Record<string, unknown>, key: string, index: number): string[] {
  const value = row[key];
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || item.trim() === "")) {
    throw new Error(`Advisory bulletin ${index} has an invalid ${key}.`);
  }
  return value;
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

function matchesQuery(blob: string, query: string): boolean {
  const normalized = normalizeSearch(query);
  if (!normalized) return true;
  if (blob.includes(normalized)) return true;
  const compactQuery = normalized.replaceAll(" ", "");
  if (!compactQuery) return true;
  return blob.replaceAll(" ", "").includes(compactQuery);
}

function searchBlob(bulletin: AdvisoryBulletin): string {
  const cached = searchBlobs.get(bulletin);
  if (cached) return cached;
  const parts = bulletin.cfrParts.map((part) => `part ${part}`);
  const blob = normalizeSearch(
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

function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .replaceAll("§", " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
