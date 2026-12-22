import { formatNumber } from "@/lib/format";
import { slicePage } from "@/lib/paging";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export type CatalogWindow<T> = {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  from: number;
  to: number;
};

/** One page of an already filtered list. Page numbers outside the list clamp to the ends. */
export function paginateCatalog<T>(items: readonly T[], page: number, pageSize: number): CatalogWindow<T> {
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
export function catalogResultLabel(
  from: number,
  to: number,
  filtered: number,
  catalog: number,
  singular: string,
  plural: string,
): string {
  const catalogNoun = catalog === 1 ? singular : plural;
  if (filtered === 0) return `Showing 0 of ${formatNumber(catalog)} ${catalogNoun}`;
  const noun = filtered === 1 ? singular : plural;
  const range = `${formatNumber(from)}–${formatNumber(to)}`;
  const of = filtered === catalog ? catalog : filtered;
  return `Showing ${range} of ${formatNumber(of)} ${noun}`;
}

export function normalizeCatalogSearch(value: string): string {
  return value
    .toLowerCase()
    .replaceAll("§", " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function catalogMatchesQuery(blob: string, query: string): boolean {
  const normalized = normalizeCatalogSearch(query);
  if (!normalized) return true;
  if (blob.includes(normalized)) return true;
  const compactQuery = normalized.replaceAll(" ", "");
  if (!compactQuery) return true;
  return blob.replaceAll(" ", "").includes(compactQuery);
}

function catalogPlace(label: string, index?: number): string {
  return index == null ? label : `${label} ${index}`;
}

export function catalogRecord(value: unknown, label: string, index?: number): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${catalogPlace(label, index)} is not an object.`);
  }
  return value as Record<string, unknown>;
}

export function catalogRequireString(
  row: Record<string, unknown>,
  key: string,
  label: string,
  index?: number,
): string {
  const value = row[key];
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${catalogPlace(label, index)} is missing ${key}.`);
  }
  return value;
}

export function catalogRequireDate(row: Record<string, unknown>, key: string, label: string, index?: number): string {
  const value = catalogRequireString(row, key, label, index);
  if (!ISO_DATE.test(value)) throw new Error(`${catalogPlace(label, index)} has a bad ${key}.`);
  return value;
}

export function catalogStringList(row: Record<string, unknown>, key: string, label: string, index?: number): string[] {
  const value = row[key];
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || item.trim() === "")) {
    throw new Error(`${catalogPlace(label, index)} has an invalid ${key}.`);
  }
  return value;
}

export function catalogRequireHttpsUrl(
  row: Record<string, unknown>,
  key: string,
  label: string,
  index?: number,
): string {
  const value = catalogRequireString(row, key, label, index);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${catalogPlace(label, index)} has an invalid ${key}.`);
  }
  if (url.protocol !== "https:") throw new Error(`${catalogPlace(label, index)} ${key} is not https.`);
  return value;
}
