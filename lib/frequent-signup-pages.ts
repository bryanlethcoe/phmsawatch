import { unstable_cache } from "next/cache";
import { canQueryDatabase, databaseConfigured, logError, query } from "@/lib/db";
import { isUndefinedColumn } from "@/lib/pageview";
import {
  canonicalDetailPath,
  fallbackFrequentSignupPages,
  normalizeSearchPath,
  queryFromSearch,
  splitPathAndSearch,
  type FrequentSignupPages,
} from "@/lib/timed-signup";

/** Refresh the frequently searched set once a day. Independent of the 7-day page ISR window. */
export const FREQUENT_SIGNUP_REVALIDATE_SECONDS = 86_400;

export const FREQUENT_SIGNUP_WINDOW_DAYS = 30;
export const FREQUENT_SIGNUP_TOP_DETAILS = 50;
export const FREQUENT_SIGNUP_TOP_SEARCHES = 40;
export const FREQUENT_SIGNUP_MIN_VIEWS = 2;

const WINDOW_INTERVAL = `${FREQUENT_SIGNUP_WINDOW_DAYS} days`;

export type FrequentSignupQuery = <T>(text: string, params?: unknown[]) => Promise<T[]>;

interface PathCountRow {
  path: string;
  views: number;
}

interface ZeroSearchRow {
  query: string;
  filters: unknown;
  hits: number;
}

const DETAIL_PAGEVIEW_SQL = `
  SELECT path, count(*)::int AS views
  FROM pageviews
  WHERE created_at >= now() - $1::interval
    AND COALESCE(is_bot, false) = false
    AND (
      path LIKE '/records/%'
      OR path LIKE '/nrc/%'
      OR path LIKE '/operators/%'
      OR path LIKE '/interpretations/%'
      OR path LIKE '/companies/%'
      OR path LIKE '/cfr/%'
    )
  GROUP BY path
`;

const DETAIL_PAGEVIEW_SQL_NO_BOT = `
  SELECT path, count(*)::int AS views
  FROM pageviews
  WHERE created_at >= now() - $1::interval
    AND (
      path LIKE '/records/%'
      OR path LIKE '/nrc/%'
      OR path LIKE '/operators/%'
      OR path LIKE '/interpretations/%'
      OR path LIKE '/companies/%'
      OR path LIKE '/cfr/%'
    )
  GROUP BY path
`;

const SEARCH_PAGEVIEW_SQL = `
  SELECT path, count(*)::int AS views
  FROM pageviews
  WHERE created_at >= now() - $1::interval
    AND COALESCE(is_bot, false) = false
    AND (
      path LIKE '/?%'
      OR path LIKE '/operators?%'
      OR path LIKE '/companies?%'
    )
  GROUP BY path
`;

const SEARCH_PAGEVIEW_SQL_NO_BOT = `
  SELECT path, count(*)::int AS views
  FROM pageviews
  WHERE created_at >= now() - $1::interval
    AND (
      path LIKE '/?%'
      OR path LIKE '/operators?%'
      OR path LIKE '/companies?%'
    )
  GROUP BY path
`;

const ZERO_SEARCH_SQL = `
  SELECT query, filters, count(*)::int AS hits
  FROM zero_result_searches
  WHERE created_at >= now() - $1::interval
  GROUP BY query, filters
  ORDER BY hits DESC, query ASC
  LIMIT $2
`;

function asCount(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function topKeys(counts: Map<string, number>, limit: number, min: number): string[] {
  return [...counts.entries()]
    .filter(([, views]) => views >= min)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([key]) => key);
}

function addCount(counts: Map<string, number>, key: string | null, views: number): void {
  if (!key || views <= 0) return;
  counts.set(key, (counts.get(key) ?? 0) + views);
}

function filtersRecord(value: unknown): Record<string, unknown> {
  if (!value) return {};
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  if (typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  return {};
}

/** Rebuild a home search URL from a zero-result log row. */
export function pathFromZeroResultSearch(queryText: string, filters: unknown): string | null {
  const record = filtersRecord(filters);
  const params = new URLSearchParams();
  const q = (queryText || String(record.q ?? "")).trim();
  if (q) params.set("q", q.slice(0, 200));
  const recordType = String(record.recordType ?? "").trim();
  if (recordType === "enforcement" || recordType === "incident" || recordType === "nrc") params.set("type", recordType);
  const system = String(record.systemType ?? "").trim();
  if (system) params.set("system", system);
  const cfr = String(record.cfr ?? "").trim();
  if (cfr) params.set("cfr", cfr.slice(0, 80));
  const location = String(record.location ?? "").trim();
  if (location) params.set("loc", location.slice(0, 40));
  const year = String(record.year ?? "").trim();
  if (/^(19|20)\d{2}$/.test(year)) params.set("year", year);
  const company = String(record.company ?? "").trim().toLowerCase();
  if (company) params.set("company", company.slice(0, 80));
  if (record.linked === true || record.linked === "1") params.set("linked", "1");
  const search = params.toString();
  if (!search) return null;
  return normalizeSearchPath(`/?${search}`);
}

export function assembleFrequentSignupPages(input: {
  detailRows: PathCountRow[];
  searchRows: PathCountRow[];
  zeroRows?: ZeroSearchRow[];
  now?: Date;
}): FrequentSignupPages {
  const detailCounts = new Map<string, number>();
  for (const row of input.detailRows) {
    const { pathname } = splitPathAndSearch(row.path);
    addCount(detailCounts, canonicalDetailPath(pathname), asCount(row.views));
  }

  const searchCounts = new Map<string, number>();
  const queryCounts = new Map<string, number>();
  for (const row of input.searchRows) {
    const normalized = normalizeSearchPath(row.path);
    addCount(searchCounts, normalized, asCount(row.views));
    if (normalized) addCount(queryCounts, queryFromSearch(splitPathAndSearch(normalized).search) || null, asCount(row.views));
  }

  for (const row of input.zeroRows ?? []) {
    const hits = asCount(row.hits);
    const rebuilt = pathFromZeroResultSearch(row.query, row.filters);
    addCount(searchCounts, rebuilt, hits);
    const q = (row.query || "").trim().toLowerCase();
    if (q) addCount(queryCounts, q, hits);
  }

  const detailPaths = topKeys(detailCounts, FREQUENT_SIGNUP_TOP_DETAILS, FREQUENT_SIGNUP_MIN_VIEWS);
  const searchPaths = topKeys(searchCounts, FREQUENT_SIGNUP_TOP_SEARCHES, FREQUENT_SIGNUP_MIN_VIEWS);
  const queries = topKeys(queryCounts, FREQUENT_SIGNUP_TOP_SEARCHES, FREQUENT_SIGNUP_MIN_VIEWS);

  if (detailPaths.length === 0 && searchPaths.length === 0 && queries.length === 0) {
    return fallbackFrequentSignupPages(input.now);
  }

  return {
    source: "logs",
    matchMode: "frequent",
    generatedAt: (input.now ?? new Date()).toISOString(),
    windowDays: FREQUENT_SIGNUP_WINDOW_DAYS,
    detailPaths,
    searchPaths,
    queries,
  };
}

async function queryPathCounts(
  run: FrequentSignupQuery,
  withBot: string,
  withoutBot: string,
): Promise<PathCountRow[]> {
  try {
    return await run<PathCountRow>(withBot, [WINDOW_INTERVAL]);
  } catch (error) {
    if (!isUndefinedColumn(error)) throw error;
    return run<PathCountRow>(withoutBot, [WINDOW_INTERVAL]);
  }
}

/**
 * Read the last 30 days of human pageviews and zero-result searches.
 * Missing DATABASE_URL, a failed query, or an empty rollup returns the
 * high-intent fallback so builds and previews still work.
 */
export async function loadFrequentSignupPages(
  run: FrequentSignupQuery = query as FrequentSignupQuery,
  now = new Date(),
): Promise<FrequentSignupPages> {
  if (!databaseConfigured() && run === (query as FrequentSignupQuery)) {
    return fallbackFrequentSignupPages(now);
  }
  if (run === (query as FrequentSignupQuery) && !canQueryDatabase()) {
    return fallbackFrequentSignupPages(now);
  }

  try {
    const [detailRows, searchRows, zeroRows] = await Promise.all([
      queryPathCounts(run, DETAIL_PAGEVIEW_SQL, DETAIL_PAGEVIEW_SQL_NO_BOT),
      queryPathCounts(run, SEARCH_PAGEVIEW_SQL, SEARCH_PAGEVIEW_SQL_NO_BOT),
      run<ZeroSearchRow>(ZERO_SEARCH_SQL, [WINDOW_INTERVAL, FREQUENT_SIGNUP_TOP_SEARCHES]).catch(() => []),
    ]);
    return assembleFrequentSignupPages({ detailRows, searchRows, zeroRows, now });
  } catch (error) {
    await logError("loadFrequentSignupPages", error);
    return fallbackFrequentSignupPages(now);
  }
}

async function loadFrequentSignupPagesCached(): Promise<FrequentSignupPages> {
  return loadFrequentSignupPages();
}

/**
 * Daily cached rollup. Outside the Next server runtime the loader runs
 * directly so tests stay plain. A miss queries Neon once, then serves that
 * set for 24 hours. Page renders do not query pageviews themselves.
 */
export async function getFrequentSignupPages(): Promise<FrequentSignupPages> {
  if (!process.env.NEXT_RUNTIME) return loadFrequentSignupPages();
  return unstable_cache(loadFrequentSignupPagesCached, ["frequent-signup-pages-v1"], {
    revalidate: FREQUENT_SIGNUP_REVALIDATE_SECONDS,
  })();
}
