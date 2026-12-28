import { cache } from "react";
import {
  canQueryDatabase,
  databaseConfigured,
  ensureSchemaOnce,
  ENTRY_DETAIL_SELECT_LIST,
  ENTRY_SELECT_LIST,
  logError,
  markDatabaseDown,
  query,
  rowToRecord,
  type EntryRow,
} from "@/lib/db";
import { PAGE_SIZE, slicePage } from "@/lib/paging";
import { tallyAssessed } from "@/lib/penalty";
import {
  cfrSectionAliases,
  displayCfrSection,
  displayCfrSections,
  hasSpecificCfrCitation,
  isPartOnlyCitation,
  normalizeCfrSections,
  partitionCfrCitations,
} from "@/lib/cfr";
import { companyScope } from "@/lib/company-read";
import {
  buildCfrIndex,
  buildOperators,
  cfrPart,
  collectLocations,
  collectYears,
  compareRecordsByDate,
  emptyFilters,
  filterRecords,
  findCfrSection,
  hasActiveFilters,
  recordsCiting,
  recordsForOperator,
  recordsInOpids,
  sectionSlug,
  summarizeRecords,
  tallyPropertyDamage,
} from "@/lib/records";
import { nameKeyLike, nameQueryHit, sqlNameMatchClause } from "@/lib/name-search";
import { browseFiltersCacheable, filterCacheKey, isStableRecordId, PUBLIC_CACHE_PAGE_LIMIT, remember } from "@/lib/public-cache";
import { loadSeed } from "@/lib/seed";
import { mergeDocketPage, pageDated, type DatedDocketItem, type DocketRecord } from "@/lib/docket";
import { bundledCaseIds, bundledIncidentIds, recordParticipatesInLink } from "@/lib/enforcement-link-data";
import { verifiedMissingCaseIds, verifiedMissingIncidentIds } from "@/lib/verified-missing-incident-links";
import {
  countAllNrc,
  countNrcForBrowse,
  filterNrc,
  listNrcForBrowse,
  nrcBrowseFacets,
  nrcDatedItem,
  nrcStored,
} from "@/lib/nrc-read";
import { loadNrcSeed } from "@/lib/nrc-seed";
import { isUndefinedColumn } from "@/lib/pageview";
import type {
  AdminStats,
  CfrSectionSummary,
  DatasetSummary,
  LiveStats,
  OperatorSummary,
  PhmsaRecord,
  SearchFilters,
  SponsorWeek,
  VisitorAttribution,
  VisitorAttributionWindow,
} from "@/lib/types";

const SITEMAP_RECORDS = 1_400;
const SITEMAP_OPERATORS = 350;
const SITEMAP_SECTIONS = 200;

export interface DocketPage {
  records: PhmsaRecord[];
  total: number;
  page: number;
  source: "postgres" | "seed" | "mixed";
}

export interface HomeDocket extends Omit<DocketPage, "records"> {
  records: DocketRecord[];
  summary: DatasetSummary;
  years: number[];
  locations: { regions: string[]; states: string[] };
  /** NRC rows inside the filtered result, including ones on other pages. */
  nrcMatched: number;
}

export interface OperatorFilterTotals {
  operators: number;
  enforcement: number;
  incident: number;
  proposed: number;
  assessed: number;
  assessedCases: number;
  propertyDamage: number;
  propertyDamageIncidents: number;
}

export interface OperatorDirectory {
  operators: OperatorSummary[];
  total: number;
  page: number;
  query: string;
  company: string;
  /** Present when a search or company filter is active. One aggregate over that operator set. */
  filterTotals: OperatorFilterTotals | null;
  source: "postgres" | "seed";
}

export interface OperatorPageData {
  operator: OperatorSummary;
  enforcement: PhmsaRecord[];
  incidents: PhmsaRecord[];
  enforcementTotal: number;
  incidentTotal: number;
  proposedPenalty: number;
  assessedPenalty: number;
  assessedCases: number;
  propertyDamage: number;
  propertyDamageIncidents: number;
  sections: string[];
  years: number[];
  page: number;
  source: "postgres" | "seed";
}

export interface CfrIndexPage {
  top: CfrSectionSummary[];
  sections: CfrSectionSummary[];
  /** Bare part tokens, kept out of the most-cited ranking. */
  parts: CfrSectionSummary[];
  total: number;
  page: number;
  source: "postgres" | "seed";
}

export interface CfrSectionPageData {
  section: CfrSectionSummary;
  records: PhmsaRecord[];
  total: number;
  page: number;
  years: number[];
  /** Cases on this part page that also cite a specific section. Null for section pages. */
  alsoSpecific: number | null;
  source: "postgres" | "seed";
}

export interface SitemapSlice {
  records: { id: string; date: string | null }[];
  operators: { opid: string; latest: string | null }[];
  sections: string[];
}

interface DocketScope {
  opid?: string;
  /** Company-family OpIDs. An empty array matches nothing. Omit for every operator. */
  opids?: string[];
  cfrSection?: string;
  /** Every stored spelling of one section, including quoted leftovers. */
  cfrSections?: string[];
  recordType?: "enforcement" | "incident";
}

interface OperatorSqlRow {
  opid: string;
  operator_name: string;
  record_count: number;
  enforcement_count: number;
  incident_count: number;
  proposed_penalty: number;
  assessed_penalty: number;
  assessed_cases: number;
  system_types: string[] | null;
  states: string[] | null;
  regions: string[] | null;
  latest_date: string | null;
  years?: unknown;
}

interface CfrSqlRow {
  section: string;
  count: number;
  operator_count: number;
  proposed_penalty: number;
  assessed_penalty: number;
  assessed_cases: number;
}

const HOME_SUMMARY_SQL = `
  SELECT
    count(*) FILTER (WHERE record_type = 'enforcement')::int AS enforcement,
    count(*) FILTER (WHERE record_type = 'incident')::int AS incident,
    count(DISTINCT opid)::int AS operators,
    COALESCE(SUM(proposed_penalty) FILTER (WHERE record_type = 'enforcement'), 0)::float8 AS proposed_penalty,
    COALESCE(SUM(assessed_penalty) FILTER (WHERE record_type = 'enforcement' AND assessed_penalty IS NOT NULL), 0)::float8 AS assessed_penalty,
    count(*) FILTER (WHERE record_type = 'enforcement' AND assessed_penalty IS NOT NULL)::int AS assessed_cases,
    MIN((EXTRACT(YEAR FROM event_date))::int) FILTER (WHERE record_type = 'enforcement' AND assessed_penalty IS NOT NULL AND event_date IS NOT NULL) AS assessed_since,
    COALESCE(SUM(property_damage) FILTER (WHERE record_type = 'incident' AND property_damage IS NOT NULL), 0)::float8 AS property_damage,
    count(*) FILTER (WHERE record_type = 'incident' AND property_damage IS NOT NULL)::int AS property_damage_incidents,
    COALESCE(ARRAY_AGG(DISTINCT (EXTRACT(YEAR FROM event_date))::int) FILTER (WHERE event_date IS NOT NULL), '{}') AS years,
    COALESCE(ARRAY_AGG(DISTINCT state) FILTER (WHERE state IS NOT NULL AND btrim(state) <> ''), '{}') AS states,
    COALESCE(ARRAY_AGG(DISTINCT region) FILTER (WHERE region IS NOT NULL AND btrim(region) <> ''), '{}') AS regions
  FROM entries
`;

/** Same penalty rules as the home summary, limited by the browse WHERE clause. */
const FILTERED_SUMMARY_SQL = `
  SELECT
    count(*) FILTER (WHERE record_type = 'enforcement')::int AS enforcement,
    count(*) FILTER (WHERE record_type = 'incident')::int AS incident,
    count(DISTINCT opid)::int AS operators,
    COALESCE(SUM(proposed_penalty) FILTER (WHERE record_type = 'enforcement'), 0)::float8 AS proposed_penalty,
    COALESCE(SUM(assessed_penalty) FILTER (WHERE record_type = 'enforcement' AND assessed_penalty IS NOT NULL), 0)::float8 AS assessed_penalty,
    count(*) FILTER (WHERE record_type = 'enforcement' AND assessed_penalty IS NOT NULL)::int AS assessed_cases,
    MIN((EXTRACT(YEAR FROM event_date))::int) FILTER (WHERE record_type = 'enforcement' AND assessed_penalty IS NOT NULL AND event_date IS NOT NULL) AS assessed_since,
    COALESCE(SUM(property_damage) FILTER (WHERE record_type = 'incident' AND property_damage IS NOT NULL), 0)::float8 AS property_damage,
    count(*) FILTER (WHERE record_type = 'incident' AND property_damage IS NOT NULL)::int AS property_damage_incidents
  FROM entries
`;

const OPERATOR_SQL = `
  SELECT
    opid,
    MODE() WITHIN GROUP (ORDER BY operator_name) AS operator_name,
    count(*)::int AS record_count,
    count(*) FILTER (WHERE record_type = 'enforcement')::int AS enforcement_count,
    count(*) FILTER (WHERE record_type = 'incident')::int AS incident_count,
    COALESCE(SUM(proposed_penalty) FILTER (WHERE record_type = 'enforcement'), 0)::float8 AS proposed_penalty,
    COALESCE(SUM(assessed_penalty) FILTER (WHERE record_type = 'enforcement' AND assessed_penalty IS NOT NULL), 0)::float8 AS assessed_penalty,
    count(*) FILTER (WHERE record_type = 'enforcement' AND assessed_penalty IS NOT NULL)::int AS assessed_cases,
    COALESCE(ARRAY_AGG(DISTINCT system_type) FILTER (WHERE system_type IS NOT NULL AND btrim(system_type) <> ''), '{}') AS system_types,
    COALESCE(ARRAY_AGG(DISTINCT state) FILTER (WHERE state IS NOT NULL AND btrim(state) <> ''), '{}') AS states,
    COALESCE(ARRAY_AGG(DISTINCT region) FILTER (WHERE region IS NOT NULL AND btrim(region) <> ''), '{}') AS regions,
    MAX(event_date)::text AS latest_date,
    COALESCE(ARRAY_AGG(DISTINCT (EXTRACT(YEAR FROM event_date))::int) FILTER (WHERE event_date IS NOT NULL), '{}') AS years
  FROM entries
  WHERE opid = $1
  GROUP BY opid
`;

const CFR_AGG = `
  SELECT
    cited.section AS section,
    count(*)::int AS count,
    count(DISTINCT e.opid)::int AS operator_count,
    COALESCE(SUM(e.proposed_penalty), 0)::float8 AS proposed_penalty,
    COALESCE(SUM(e.assessed_penalty) FILTER (WHERE e.assessed_penalty IS NOT NULL), 0)::float8 AS assessed_penalty,
    count(*) FILTER (WHERE e.assessed_penalty IS NOT NULL)::int AS assessed_cases
  FROM entries e
  CROSS JOIN LATERAL jsonb_array_elements_text(e.cfr_sections) AS cited(section)
  WHERE e.record_type = 'enforcement' AND cited.section <> ''
  GROUP BY cited.section
`;

export const getHomeDocket = cache(async (filters: SearchFilters, page: number): Promise<HomeDocket> => {
  if (!canQueryDatabase()) {
    const scope = filters.company ? await companyScope(filters.company) : null;
    return seedHome(filters, page, scope?.opids ?? null, scope?.nameKeys ?? null);
  }
  try {
    const load = async () => {
      const scope = filters.company ? await companyScope(filters.company) : null;
      return queryHome(filters, page, scope?.opids ?? null, scope?.nameKeys ?? null);
    };
    const live = browseFiltersCacheable(filters, page)
      ? await remember(["home-docket-v3", filterCacheKey(filters), String(page)], load)
      : await load();
    if (live) return live;
  } catch (error) {
    markDatabaseDown();
    await logError("getHomeDocket", error);
  }
  const scope = filters.company ? await companyScope(filters.company) : null;
  return seedHome(filters, page, scope?.opids ?? null, scope?.nameKeys ?? null);
});

export const getRecord = cache(async (id: string): Promise<PhmsaRecord | null> => {
  if (!isStableRecordId(id)) return null;
  if (canQueryDatabase()) {
    try {
      const found = await remember(["record-v1", id], async () => {
        await ensureSchemaOnce();
        const rows = await query<EntryRow>(`SELECT ${ENTRY_DETAIL_SELECT_LIST} FROM entries WHERE case_or_report_id = $1`, [id]);
        const record = rows[0] ? rowToRecord(rows[0]) : null;
        if (record) return { hit: true as const, record };
        const counts = await query<{ n: number }>(`SELECT count(*)::int AS n FROM entries`);
        return { hit: false as const, populated: (counts[0]?.n ?? 0) > 0 };
      });
      if (found.hit) return found.record;
      if (found.populated) return null;
    } catch (error) {
      markDatabaseDown();
      await logError("getRecord", error, { id });
    }
  }
  return loadSeed().records.find((item) => item.case_or_report_id === id) ?? null;
});

export const getOperatorDirectory = cache(async (q: string, page: number, opids: string[] | null = null): Promise<OperatorDirectory> => {
  if (!canQueryDatabase()) return seedOperatorDirectory(q, page, opids);
  try {
    const load = () => queryOperatorDirectory(q, page, opids);
    const cacheable = q.trim() === "" && page >= 1 && page <= PUBLIC_CACHE_PAGE_LIMIT;
    const live = cacheable
      ? await remember(["operators-v3", q.trim(), String(page), opids === null ? "*" : opids.join(",")], load)
      : await load();
    if (live) return live;
  } catch (error) {
    markDatabaseDown();
    await logError("getOperatorDirectory", error);
  }
  return seedOperatorDirectory(q, page, opids);
});

export const getOperatorPage = cache(async (opid: string, year: string, page: number): Promise<OperatorPageData | null> => {
  if (!/^\d{1,6}$/.test(opid)) return null;
  if (canQueryDatabase()) {
    try {
      const load = async () => {
        await ensureSchemaOnce();
        const summaries = await query<OperatorSqlRow>(OPERATOR_SQL, [opid]);
        const summary = summaries[0];
        if (summary) return { hit: true as const, page: await queryOperatorPage(summary, opid, year, page) };
        const counts = await query<{ n: number }>(`SELECT count(*)::int AS n FROM entries`);
        return { hit: false as const, populated: (counts[0]?.n ?? 0) > 0, page: null };
      };
      const found =
        page >= 1 && page <= PUBLIC_CACHE_PAGE_LIMIT
          ? await remember(["operator-v2", opid, year, String(page)], load)
          : await load();
      if (found.hit) return found.page;
      if (found.populated) return null;
    } catch (error) {
      markDatabaseDown();
      await logError("getOperatorPage", error, { opid });
    }
  }
  return seedOperatorPage(opid, year, page);
});

export const getCfrIndex = cache(async (page: number): Promise<CfrIndexPage> => {
  if (!canQueryDatabase()) return seedCfrIndex(page);
  try {
    const rows = await cachedCfrAggregates();
    if (rows) return pageCfrIndex(rows, page);
  } catch (error) {
    markDatabaseDown();
    await logError("getCfrIndex", error);
  }
  return seedCfrIndex(page);
});

export const getCfrSectionPage = cache(async (param: string, year: string, page: number): Promise<CfrSectionPageData | null> => {
  if (canQueryDatabase()) {
    try {
      const rows = await cachedCfrAggregates();
      if (rows && rows.length > 0) {
        const aliases = cfrSectionAliases(
          rows.map((row) => row.section),
          param,
        );
        const section = displayCfrSection(aliases);
        if (!section) return null;
        return await remember(["cfr-section-v1", section, year, String(page), aliases.join("\n")], () =>
          queryCfrSection(section, aliases, year, page),
        );
      }
      if (rows) {
        const counts = await query<{ n: number }>(`SELECT count(*)::int AS n FROM entries`);
        if ((counts[0]?.n ?? 0) > 0) return null;
      }
    } catch (error) {
      markDatabaseDown();
      await logError("getCfrSectionPage", error, { param });
    }
  }
  return seedCfrSection(param, year, page);
});

export async function getDigestRecords(): Promise<PhmsaRecord[]> {
  const live = await readDatabase("getDigestRecords", async () => {
    const rows = await query<EntryRow>(
      `SELECT ${ENTRY_SELECT_LIST} FROM (
         (SELECT ${ENTRY_SELECT_LIST} FROM entries WHERE record_type = 'enforcement'
          ORDER BY event_date DESC NULLS LAST, case_or_report_id ASC LIMIT 12)
         UNION ALL
         (SELECT ${ENTRY_SELECT_LIST} FROM entries WHERE record_type = 'incident'
          ORDER BY event_date DESC NULLS LAST, case_or_report_id ASC LIMIT 12)
       ) recent`,
    );
    const records = mapRows(rows);
    return records.length > 0 ? records : null;
  });
  return live ?? loadSeed().records;
}

export async function getSitemapSlice(): Promise<SitemapSlice> {
  if (canQueryDatabase()) {
    try {
      const live = await remember(["sitemap-slice-v1"], () => loadSitemapSlice());
      if (live) return live;
    } catch (error) {
      markDatabaseDown();
      await logError("getSitemapSlice", error);
    }
  }
  return seedSitemapSlice();
}

async function loadSitemapSlice(): Promise<SitemapSlice | null> {
    await ensureSchemaOnce();
    const counts = await query<{ n: number }>(`SELECT count(*)::int AS n FROM entries`);
    if ((counts[0]?.n ?? 0) === 0) return null;
    const [records, operators, sections] = await Promise.all([
      query<{ case_or_report_id: string; event_date: string | null }>(
        `SELECT case_or_report_id, event_date::text AS event_date
         FROM entries
         ORDER BY event_date DESC NULLS LAST, case_or_report_id ASC
         LIMIT ${SITEMAP_RECORDS}`,
      ),
      query<{ opid: string; latest: string | null }>(
        `SELECT opid, MAX(event_date)::text AS latest
         FROM entries
         GROUP BY opid
         ORDER BY MAX(event_date) DESC NULLS LAST, opid ASC
         LIMIT ${SITEMAP_OPERATORS}`,
      ),
      query<{ section: string }>(
        `SELECT cited.section AS section
         FROM entries e
         CROSS JOIN LATERAL jsonb_array_elements_text(e.cfr_sections) AS cited(section)
         WHERE e.record_type = 'enforcement' AND cited.section <> ''
         GROUP BY cited.section
         ORDER BY count(*) DESC, cited.section ASC
         LIMIT ${SITEMAP_SECTIONS}`,
      ),
    ]);
    return {
      records: records.map((row) => ({ id: row.case_or_report_id, date: row.event_date })),
      operators: operators.map((row) => ({ opid: row.opid, latest: row.latest })),
      sections: normalizeCfrSections(sections.map((row) => row.section)),
    };
}

function seedSitemapSlice(): SitemapSlice {
  const seed = loadSeed().records;
  return {
    records: [...seed]
      .sort(compareRecordsByDate)
      .slice(0, SITEMAP_RECORDS)
      .map((record) => ({ id: record.case_or_report_id, date: record.date })),
    operators: [...buildOperators(seed)]
      .sort((a, b) => (b.latest_date ?? "").localeCompare(a.latest_date ?? "") || a.opid.localeCompare(b.opid))
      .slice(0, SITEMAP_OPERATORS)
      .map((operator) => ({ opid: operator.opid, latest: operator.latest_date })),
    sections: buildCfrIndex(seed)
      .slice(0, SITEMAP_SECTIONS)
      .map((section) => section.section),
  };
}

export async function getActiveSponsor(): Promise<SponsorWeek | null> {
  if (!canQueryDatabase()) return null;
  try {
    return await remember(["active-sponsor-v1"], loadActiveSponsor);
  } catch (error) {
    markDatabaseDown();
    await logError("getActiveSponsor", error);
    return null;
  }
}

async function loadActiveSponsor(): Promise<SponsorWeek | null> {
  await ensureSchemaOnce();
  const rows = await query<SponsorWeek>(
    `SELECT id::text, sponsor_slug, sponsor_name, tagline, target_url,
            week_start::text, week_end::text, active
     FROM sponsor_weeks
     WHERE active = true
       AND week_start <= CURRENT_DATE
       AND (week_end IS NULL OR week_end >= CURRENT_DATE)
     ORDER BY week_start DESC
     LIMIT 1`,
  );
  return rows[0] ?? null;
}

export async function getLiveStats(): Promise<LiveStats | null> {
  if (!databaseConfigured()) return null;
  try {
    const rows = await query<{
      pageviews: number;
      subscribers: number;
      records: number;
      operators: number;
    }>(
      `SELECT
         (SELECT count(*)::int FROM pageviews) AS pageviews,
         (SELECT count(*)::int FROM signups) AS subscribers,
         (SELECT count(*)::int FROM entries) AS records,
         (SELECT count(DISTINCT opid)::int FROM entries) AS operators`,
    );
    return rows[0] ?? null;
  } catch (error) {
    markDatabaseDown();
    await logError("getLiveStats", error);
    return null;
  }
}

const ATTRIBUTION_LIMIT = 15;

function emptyAttributionWindow(unclassified = 0): VisitorAttributionWindow {
  return {
    human: 0,
    bot: 0,
    unclassified,
    countries: [],
    regions: [],
    referrers: [],
  };
}

async function attributionWindow(interval: "7 days" | "30 days"): Promise<VisitorAttributionWindow> {
  const [counts, countries, regions, referrers] = await Promise.all([
    query<{ human: number; bot: number; unclassified: number }>(
      `SELECT
         count(*) FILTER (WHERE is_bot IS FALSE)::int AS human,
         count(*) FILTER (WHERE is_bot IS TRUE)::int AS bot,
         count(*) FILTER (WHERE is_bot IS NULL)::int AS unclassified
       FROM pageviews
       WHERE created_at >= now() - $1::interval`,
      [interval],
    ),
    query<{ country: string; views: number }>(
      `SELECT country, count(*)::int AS views
       FROM pageviews
       WHERE created_at >= now() - $1::interval
         AND COALESCE(is_bot, false) = false
         AND country IS NOT NULL
       GROUP BY country
       ORDER BY views DESC, country ASC
       LIMIT $2`,
      [interval, ATTRIBUTION_LIMIT],
    ),
    query<{ country: string; region: string; views: number }>(
      `SELECT country, region, count(*)::int AS views
       FROM pageviews
       WHERE created_at >= now() - $1::interval
         AND COALESCE(is_bot, false) = false
         AND country IS NOT NULL
         AND region IS NOT NULL
       GROUP BY country, region
       ORDER BY views DESC, country ASC, region ASC
       LIMIT $2`,
      [interval, ATTRIBUTION_LIMIT],
    ),
    query<{ referrer: string; views: number }>(
      `SELECT referrer, count(*)::int AS views
       FROM pageviews
       WHERE created_at >= now() - $1::interval
         AND COALESCE(is_bot, false) = false
         AND referrer IS NOT NULL
       GROUP BY referrer
       ORDER BY views DESC, referrer ASC
       LIMIT $2`,
      [interval, ATTRIBUTION_LIMIT],
    ),
  ]);
  const row = counts[0];
  return {
    human: row?.human ?? 0,
    bot: row?.bot ?? 0,
    unclassified: row?.unclassified ?? 0,
    countries,
    regions,
    referrers,
  };
}

async function getVisitorAttribution(views7: number, views30: number): Promise<VisitorAttribution> {
  try {
    await ensureSchemaOnce();
  } catch (error) {
    await logError("getAdminStats.schema", error);
  }
  try {
    const [days_7, days_30] = await Promise.all([attributionWindow("7 days"), attributionWindow("30 days")]);
    return {
      schema_ready: true,
      days_7,
      days_30,
    };
  } catch (error) {
    if (!isUndefinedColumn(error)) throw error;
    return {
      schema_ready: false,
      days_7: emptyAttributionWindow(views7),
      days_30: emptyAttributionWindow(views30),
    };
  }
}

export async function getAdminStats(): Promise<AdminStats> {
  const rows = await query<{
    enforcement: number;
    incident: number;
    nrc: number;
    lng: number;
    total: number;
    operators: number;
    pending_submissions: number;
    signups: number;
    views_7: number;
    views_30: number;
    views_all: number;
    sponsor_weeks: number;
    sponsor_clicks: number;
    recent_errors: number;
  }>(
    `SELECT
       (SELECT count(*)::int FROM entries WHERE record_type = 'enforcement') AS enforcement,
       (SELECT count(*)::int FROM entries WHERE record_type = 'incident') AS incident,
       (SELECT count(*)::int FROM nrc_reports) AS nrc,
       (SELECT count(*)::int FROM entries WHERE system_type = 'LNG') AS lng,
       (SELECT count(*)::int FROM entries) AS total,
       (SELECT count(DISTINCT opid)::int FROM entries) AS operators,
       (SELECT count(*)::int FROM submissions WHERE status = 'pending') AS pending_submissions,
       (SELECT count(*)::int FROM signups) AS signups,
       (SELECT count(*)::int FROM pageviews WHERE created_at >= now() - interval '7 days') AS views_7,
       (SELECT count(*)::int FROM pageviews WHERE created_at >= now() - interval '30 days') AS views_30,
       (SELECT count(*)::int FROM pageviews) AS views_all,
       (SELECT count(*)::int FROM sponsor_weeks) AS sponsor_weeks,
       (SELECT count(*)::int FROM sponsor_clicks) AS sponsor_clicks,
       (SELECT count(*)::int FROM errors WHERE created_at >= now() - interval '7 days') AS recent_errors`,
  );
  const row = rows[0];
  const views7 = row?.views_7 ?? 0;
  const views30 = row?.views_30 ?? 0;
  return {
    entries: {
      enforcement: row?.enforcement ?? 0,
      incident: row?.incident ?? 0,
      nrc: row?.nrc ?? 0,
      lng: row?.lng ?? 0,
      total: row?.total ?? 0,
      operators: row?.operators ?? 0,
    },
    pending_submissions: row?.pending_submissions ?? 0,
    signups: row?.signups ?? 0,
    pageviews: {
      days_7: views7,
      days_30: views30,
      all_time: row?.views_all ?? 0,
    },
    visitor_attribution: await getVisitorAttribution(views7, views30),
    sponsor_weeks: row?.sponsor_weeks ?? 0,
    sponsor_clicks: row?.sponsor_clicks ?? 0,
    recent_errors: row?.recent_errors ?? 0,
    generated_at: new Date().toISOString(),
  };
}

async function readDatabase<T>(source: string, fn: () => Promise<T | null>): Promise<T | null> {
  if (!canQueryDatabase()) return null;
  try {
    await ensureSchemaOnce();
    return await fn();
  } catch (error) {
    markDatabaseDown();
    await logError(source, error);
    return null;
  }
}

async function queryHome(
  filters: SearchFilters,
  page: number,
  opids: string[] | null,
  nameKeys: string[] | null,
): Promise<HomeDocket | null> {
  const filtered = hasActiveFilters(filters);
  const docketWhere = buildDocketWhere(filters, opids ? { opids } : {});
  const [totals, filteredTotals, nrcCount, nrcFacets] = await Promise.all([
    query<{
      enforcement: number;
      incident: number;
      operators: number;
      proposed_penalty: number;
      assessed_penalty: number;
      assessed_cases: number;
      assessed_since: number | null;
      property_damage: number;
      property_damage_incidents: number;
      years: unknown;
      states: unknown;
      regions: unknown;
    }>(HOME_SUMMARY_SQL),
    filtered
      ? query<{
          enforcement: number;
          incident: number;
          operators: number;
          proposed_penalty: number;
          assessed_penalty: number;
          assessed_cases: number;
          assessed_since: number | null;
          property_damage: number;
          property_damage_incidents: number;
        }>(`${FILTERED_SUMMARY_SQL} ${docketWhere.where}`, docketWhere.params)
      : Promise.resolve(null),
    countAllNrc(),
    filters.recordType === "nrc" ? nrcBrowseFacets() : Promise.resolve({ years: [] as number[], states: [] as string[] }),
  ]);
  const facets = totals[0];
  if (asCount(facets?.enforcement) + asCount(facets?.incident) === 0) return null;
  const row = filtered ? filteredTotals?.[0] : facets;
  const enforcement = asCount(row?.enforcement);
  const incident = asCount(row?.incident);
  const phmsaEligible = filters.recordType !== "nrc";
  const [phmsaCount, nrcMatched] = await Promise.all([
    phmsaEligible ? countDocket(filters, opids) : Promise.resolve(0),
    countNrcForBrowse(filters, nameKeys),
  ]);
  const total = phmsaCount + nrcMatched;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safe = total === 0 ? 1 : Math.min(page, pageCount);
  const records = await docketPageRecords(filters, safe, phmsaEligible, phmsaCount, nrcMatched, opids, nameKeys);
  const nrcInDatabase = (await nrcStored()) === true;
  return {
    source: nrcCount > 0 && !nrcInDatabase ? "mixed" : "postgres",
    summary: {
      total: enforcement + incident,
      enforcement,
      incident,
      nrc: filtered ? nrcMatched : nrcCount,
      operators: asCount(row?.operators),
      proposed_penalty: asCount(row?.proposed_penalty),
      assessed_penalty: asCount(row?.assessed_penalty),
      assessed_cases: asCount(row?.assessed_cases),
      assessed_since: asYear(row?.assessed_since),
      property_damage: asCount(row?.property_damage),
      property_damage_incidents: asCount(row?.property_damage_incidents),
    },
    years: filters.recordType === "nrc" ? mergeYears(numberList(facets?.years), nrcFacets.years) : numberList(facets?.years),
    locations: {
      regions: stringList(facets?.regions),
      states: filters.recordType === "nrc" ? mergeStrings(stringList(facets?.states), nrcFacets.states) : stringList(facets?.states),
    },
    records,
    total,
    page: safe,
    nrcMatched,
  };
}

async function docketPageRecords(
  filters: SearchFilters,
  safe: number,
  phmsaEligible: boolean,
  phmsaCount: number,
  nrcMatched: number,
  opids: string[] | null,
  nameKeys: string[] | null,
): Promise<HomeDocket["records"]> {
  const offset = (safe - 1) * PAGE_SIZE;
  if (nrcMatched === 0) {
    if (!phmsaEligible || phmsaCount === 0) return [];
    const paged = await queryRecordPage(filters, safe, opids ? { opids } : {});
    return paged.records;
  }
  if (!phmsaEligible || phmsaCount === 0) {
    return listNrcForBrowse(filters, PAGE_SIZE, nameKeys, offset);
  }
  // Both lists are date-sorted. The merge needs each source's prefix through this page.
  const need = safe * PAGE_SIZE;
  const [phmsaRows, nrcRows] = await Promise.all([
    listDocket(filters, need, opids),
    listNrcForBrowse(filters, need, nameKeys),
  ]);
  return mergeDocketPage(phmsaRows.map(phmsaDatedItem), nrcRows.map(nrcDatedItem), offset, PAGE_SIZE).map((item) => item.record);
}

async function countDocket(filters: SearchFilters, opids: string[] | null): Promise<number> {
  const { where, params } = buildDocketWhere(filters, opids ? { opids } : {});
  const counts = await query<{ n: number }>(`SELECT count(*)::int AS n FROM entries ${where}`, params);
  return counts[0]?.n ?? 0;
}

async function listDocket(filters: SearchFilters, limit: number, opids: string[] | null): Promise<PhmsaRecord[]> {
  const { where, params } = buildDocketWhere(filters, opids ? { opids } : {});
  const rows = await query<EntryRow>(
    `SELECT ${ENTRY_SELECT_LIST} FROM entries ${where}
     ORDER BY event_date DESC NULLS LAST, case_or_report_id ASC
     LIMIT ${limit}`,
    params,
  );
  return mapRows(rows);
}

function phmsaDatedItem(record: PhmsaRecord): DatedDocketItem {
  return { date: record.date ?? "", id: record.case_or_report_id, record };
}

function mergeYears(left: number[], right: number[]): number[] {
  return [...new Set([...left, ...right])].sort((a, b) => b - a);
}

function mergeStrings(left: string[], right: string[]): string[] {
  return [...new Set([...left, ...right])].sort((a, b) => a.localeCompare(b));
}

async function queryOperatorDirectory(q: string, page: number, opids: string[] | null): Promise<OperatorDirectory | null> {
  const totals = await query<{ n: number }>(`SELECT count(*)::int AS n FROM entries`);
  if ((totals[0]?.n ?? 0) === 0) return null;
  const like = likeContains(q.trim());
  const narrowed = Boolean(q.trim()) || opids !== null;
  const where = `
    WHERE (
      $1::text = ''
      OR ${sqlNameMatchClause("operator_name", "$2", "$4")}
      OR opid ILIKE $2 ESCAPE '!'
      OR EXISTS (SELECT 1 FROM unnest(system_types) AS item WHERE item ILIKE $2 ESCAPE '!')
      OR EXISTS (SELECT 1 FROM unnest(states) AS item WHERE item ILIKE $2 ESCAPE '!')
      OR EXISTS (SELECT 1 FROM unnest(regions) AS item WHERE item ILIKE $2 ESCAPE '!')
    )
    AND ($3::text[] IS NULL OR opid = ANY($3::text[]))
  `;
  const params = [q.trim(), like, opids, nameKeyLike(q)];
  const offset = (page - 1) * PAGE_SIZE;
  const [counts, firstRows, rollup] = await Promise.all([
    query<{ n: number }>(`SELECT count(*)::int AS n FROM (${OPERATOR_DIRECTORY_SQL}) operators ${where}`, params),
    query<OperatorSqlRow>(
      `SELECT * FROM (${OPERATOR_DIRECTORY_SQL}) operators ${where}
       ORDER BY record_count DESC, proposed_penalty DESC, operator_name ASC
       LIMIT ${PAGE_SIZE} OFFSET $5`,
      [...params, offset],
    ),
    narrowed
      ? query<OperatorFilterTotals>(
          `SELECT count(*)::int AS operators,
                  COALESCE(SUM(enforcement_count), 0)::int AS enforcement,
                  COALESCE(SUM(incident_count), 0)::int AS incident,
                  COALESCE(SUM(proposed_penalty), 0)::float8 AS proposed,
                  COALESCE(SUM(assessed_penalty), 0)::float8 AS assessed,
                  COALESCE(SUM(assessed_cases), 0)::int AS "assessedCases",
                  COALESCE(SUM(property_damage), 0)::float8 AS "propertyDamage",
                  COALESCE(SUM(property_damage_incidents), 0)::int AS "propertyDamageIncidents"
           FROM (${OPERATOR_DIRECTORY_SQL}) operators ${where}`,
          params,
        )
      : Promise.resolve(null),
  ]);
  const total = counts[0]?.n ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safe = total === 0 ? 1 : Math.min(page, pageCount);
  const rows =
    safe === page
      ? firstRows
      : await query<OperatorSqlRow>(
          `SELECT * FROM (${OPERATOR_DIRECTORY_SQL}) operators ${where}
           ORDER BY record_count DESC, proposed_penalty DESC, operator_name ASC
           LIMIT ${PAGE_SIZE} OFFSET $5`,
          [...params, (safe - 1) * PAGE_SIZE],
        );
  const summed = rollup?.[0];
  return {
    operators: rows.map(mapOperator),
    total,
    page: safe,
    query: q.trim(),
    company: "",
    filterTotals: summed
      ? {
          operators: asCount(summed.operators),
          enforcement: asCount(summed.enforcement),
          incident: asCount(summed.incident),
          proposed: asCount(summed.proposed),
          assessed: asCount(summed.assessed),
          assessedCases: asCount(summed.assessedCases),
          propertyDamage: asCount(summed.propertyDamage),
          propertyDamageIncidents: asCount(summed.propertyDamageIncidents),
        }
      : null,
    source: "postgres",
  };
}

const OPERATOR_DIRECTORY_SQL = `
  SELECT
    opid,
    MODE() WITHIN GROUP (ORDER BY operator_name) AS operator_name,
    count(*)::int AS record_count,
    count(*) FILTER (WHERE record_type = 'enforcement')::int AS enforcement_count,
    count(*) FILTER (WHERE record_type = 'incident')::int AS incident_count,
    COALESCE(SUM(proposed_penalty) FILTER (WHERE record_type = 'enforcement'), 0)::float8 AS proposed_penalty,
    COALESCE(SUM(assessed_penalty) FILTER (WHERE record_type = 'enforcement' AND assessed_penalty IS NOT NULL), 0)::float8 AS assessed_penalty,
    count(*) FILTER (WHERE record_type = 'enforcement' AND assessed_penalty IS NOT NULL)::int AS assessed_cases,
    COALESCE(SUM(property_damage) FILTER (WHERE record_type = 'incident' AND property_damage IS NOT NULL), 0)::float8 AS property_damage,
    count(*) FILTER (WHERE record_type = 'incident' AND property_damage IS NOT NULL)::int AS property_damage_incidents,
    COALESCE(ARRAY_AGG(DISTINCT system_type) FILTER (WHERE system_type IS NOT NULL AND btrim(system_type) <> ''), '{}') AS system_types,
    COALESCE(ARRAY_AGG(DISTINCT state) FILTER (WHERE state IS NOT NULL AND btrim(state) <> ''), '{}') AS states,
    COALESCE(ARRAY_AGG(DISTINCT region) FILTER (WHERE region IS NOT NULL AND btrim(region) <> ''), '{}') AS regions,
    MAX(event_date)::text AS latest_date
  FROM entries
  GROUP BY opid
`;

async function queryOperatorPage(summary: OperatorSqlRow, opid: string, year: string, page: number): Promise<OperatorPageData> {
  const filters: SearchFilters = { ...emptyFilters(), year };
  const yearNumber = year ? Number(year) : null;
  const load = (target: number) =>
    Promise.all([
      queryRecordPage(filters, target, { opid, recordType: "enforcement" }, false),
      queryRecordPage(filters, target, { opid, recordType: "incident" }, false),
    ]);
  const [penaltyRows, damageRows, sectionRows, first] = await Promise.all([
    query<{ proposed: number; assessed: number; assessed_cases: number }>(
      `SELECT COALESCE(SUM(proposed_penalty), 0)::float8 AS proposed,
              COALESCE(SUM(assessed_penalty) FILTER (WHERE assessed_penalty IS NOT NULL), 0)::float8 AS assessed,
              count(*) FILTER (WHERE assessed_penalty IS NOT NULL)::int AS assessed_cases
       FROM entries
       WHERE opid = $1 AND record_type = 'enforcement'
         AND ($2::int IS NULL OR (EXTRACT(YEAR FROM event_date))::int = $2)`,
      [opid, yearNumber],
    ),
    query<{ property_damage: number; incidents: number }>(
      `SELECT COALESCE(SUM(property_damage) FILTER (WHERE property_damage IS NOT NULL), 0)::float8 AS property_damage,
              count(*) FILTER (WHERE property_damage IS NOT NULL)::int AS incidents
       FROM entries
       WHERE opid = $1 AND record_type = 'incident'
         AND ($2::int IS NULL OR (EXTRACT(YEAR FROM event_date))::int = $2)`,
      [opid, yearNumber],
    ),
    query<{ section: string }>(
      `SELECT DISTINCT cited.section AS section
       FROM entries e
       CROSS JOIN LATERAL jsonb_array_elements_text(e.cfr_sections) AS cited(section)
       WHERE e.opid = $1 AND e.record_type = 'enforcement' AND cited.section <> ''
         AND ($2::int IS NULL OR (EXTRACT(YEAR FROM e.event_date))::int = $2)
       ORDER BY cited.section`,
      [opid, yearNumber],
    ),
    load(page),
  ]);
  let [enforcement, incidents] = first;
  const pageCount = Math.max(1, Math.ceil(enforcement.total / PAGE_SIZE), Math.ceil(incidents.total / PAGE_SIZE));
  const safe = Math.min(page, pageCount);
  if (safe !== page) [enforcement, incidents] = await load(safe);
  return {
    operator: mapOperator(summary),
    enforcement: enforcement.records,
    incidents: incidents.records,
    enforcementTotal: enforcement.total,
    incidentTotal: incidents.total,
    proposedPenalty: asCount(penaltyRows[0]?.proposed),
    assessedPenalty: asCount(penaltyRows[0]?.assessed),
    assessedCases: asCount(penaltyRows[0]?.assessed_cases),
    propertyDamage: asCount(damageRows[0]?.property_damage),
    propertyDamageIncidents: asCount(damageRows[0]?.incidents),
    sections: displayCfrSections(sectionRows.map((row) => row.section)),
    years: numberList(summary.years),
    page: safe,
    source: "postgres",
  };
}

function cachedCfrAggregates(): Promise<CfrSqlRow[] | null> {
  return remember(["cfr-aggregates-v1"], async () => {
    await ensureSchemaOnce();
    const totals = await query<{ n: number }>(`SELECT count(*)::int AS n FROM entries`);
    if ((totals[0]?.n ?? 0) === 0) return null;
    return query<CfrSqlRow>(`${CFR_AGG} ORDER BY count DESC, section ASC`);
  });
}

function pageCfrIndex(rows: CfrSqlRow[], page: number): CfrIndexPage {
  const { sections, parts } = partitionCfrCitations(rows.map(toCfrSummary));
  const total = sections.length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safe = total === 0 ? 1 : Math.min(page, pageCount);
  const start = (safe - 1) * PAGE_SIZE;
  return {
    top: sections.slice(0, 8),
    sections: sections.slice(start, start + PAGE_SIZE),
    parts,
    total,
    page: safe,
    source: "postgres",
  };
}

async function queryCfrSection(section: string, aliases: string[], year: string, page: number): Promise<CfrSectionPageData> {
  const filters: SearchFilters = { ...emptyFilters(), year, recordType: "enforcement" };
  const yearNumber = year ? Number(year) : null;
  const cited = aliases.length > 0 ? aliases : [section];
  const [docket, stats, yearRows] = await Promise.all([
    queryRecordPage(filters, page, { cfrSections: cited, recordType: "enforcement" }),
    query<{ count: number; operator_count: number; proposed_penalty: number; assessed_penalty: number; assessed_cases: number }>(
      `SELECT count(*)::int AS count,
              count(DISTINCT opid)::int AS operator_count,
              COALESCE(SUM(proposed_penalty) FILTER (WHERE record_type = 'enforcement'), 0)::float8 AS proposed_penalty,
              COALESCE(SUM(assessed_penalty) FILTER (WHERE assessed_penalty IS NOT NULL), 0)::float8 AS assessed_penalty,
              count(*) FILTER (WHERE assessed_penalty IS NOT NULL)::int AS assessed_cases
       FROM entries
       WHERE record_type = 'enforcement'
         AND EXISTS (
           SELECT 1 FROM jsonb_array_elements_text(cfr_sections) AS cited(section)
           WHERE cited.section = ANY($1::text[])
         )
         AND ($2::int IS NULL OR (EXTRACT(YEAR FROM event_date))::int = $2)`,
      [cited, yearNumber],
    ),
    query<{ years: unknown }>(
      `SELECT COALESCE(ARRAY_AGG(DISTINCT (EXTRACT(YEAR FROM event_date))::int) FILTER (WHERE event_date IS NOT NULL), '{}') AS years
       FROM entries
       WHERE record_type = 'enforcement'
         AND EXISTS (
           SELECT 1 FROM jsonb_array_elements_text(cfr_sections) AS cited(section)
           WHERE cited.section = ANY($1::text[])
         )`,
      [cited],
    ),
  ]);
  const stat = stats[0];
  const alsoSpecific = isPartOnlyCitation(section) ? await countAlsoSpecific(cited, yearNumber) : null;
  return {
    section: {
      section,
      part: cfrPart(section),
      slug: sectionSlug(section),
      count: asCount(stat?.count),
      operator_count: asCount(stat?.operator_count),
      proposed_penalty: asCount(stat?.proposed_penalty),
      assessed_penalty: asCount(stat?.assessed_penalty),
      assessed_cases: asCount(stat?.assessed_cases),
    },
    records: docket.records,
    total: docket.total,
    page: docket.page,
    years: numberList(yearRows[0]?.years),
    alsoSpecific,
    source: "postgres",
  };
}

async function countAlsoSpecific(aliases: string[], yearNumber: number | null): Promise<number> {
  const rows = await query<{ cfr_sections: unknown }>(
    `SELECT cfr_sections
     FROM entries
     WHERE record_type = 'enforcement'
       AND EXISTS (
         SELECT 1 FROM jsonb_array_elements_text(cfr_sections) AS cited(section)
         WHERE cited.section = ANY($1::text[])
       )
       AND ($2::int IS NULL OR (EXTRACT(YEAR FROM event_date))::int = $2)`,
    [aliases, yearNumber],
  );
  return rows.filter((row) => hasSpecificCfrCitation(row.cfr_sections)).length;
}

async function queryRecordPage(
  filters: SearchFilters,
  page: number,
  scope: DocketScope = {},
  clamp = true,
): Promise<{ records: PhmsaRecord[]; total: number; page: number }> {
  const { where, params } = buildDocketWhere(filters, scope);
  const offset = (page - 1) * PAGE_SIZE;
  const [counts, rows] = await Promise.all([
    query<{ n: number }>(`SELECT count(*)::int AS n FROM entries ${where}`, params),
    query<EntryRow>(
      `SELECT ${ENTRY_SELECT_LIST} FROM entries ${where}
       ORDER BY event_date DESC NULLS LAST, case_or_report_id ASC
       LIMIT ${PAGE_SIZE} OFFSET $${params.length + 1}`,
      [...params, offset],
    ),
  ]);
  const total = counts[0]?.n ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safe = total === 0 ? 1 : Math.min(page, pageCount);
  if (clamp && safe !== page && total > 0) {
    const corrected = await query<EntryRow>(
      `SELECT ${ENTRY_SELECT_LIST} FROM entries ${where}
       ORDER BY event_date DESC NULLS LAST, case_or_report_id ASC
       LIMIT ${PAGE_SIZE} OFFSET $${params.length + 1}`,
      [...params, (safe - 1) * PAGE_SIZE],
    );
    return { records: mapRows(corrected), total, page: safe };
  }
  return { records: mapRows(rows), total, page: clamp ? safe : page };
}

function buildDocketWhere(filters: SearchFilters, scope: DocketScope): { where: string; params: unknown[] } {
  const params: unknown[] = [];
  const parts: string[] = [];
  const add = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };

  if (scope.opid) parts.push(`opid = ${add(scope.opid)}`);
  if (scope.opids) parts.push(`opid = ANY(${add(scope.opids)}::text[])`);
  if (scope.cfrSections && scope.cfrSections.length > 0) {
    parts.push(
      `EXISTS (
         SELECT 1 FROM jsonb_array_elements_text(cfr_sections) AS cited(section)
         WHERE cited.section = ANY(${add(scope.cfrSections)}::text[])
       )`,
    );
  } else if (scope.cfrSection) {
    parts.push(`cfr_sections @> jsonb_build_array(${add(scope.cfrSection)}::text)`);
  }

  const recordType = scope.recordType ?? (filters.recordType !== "all" ? filters.recordType : "");
  if (recordType) parts.push(`record_type = ${add(recordType)}`);
  if (filters.systemType) parts.push(`system_type = ${add(filters.systemType)}`);
  if (filters.location) {
    const token = add(filters.location);
    parts.push(`(LOWER(COALESCE(state, '')) = LOWER(${token}) OR LOWER(COALESCE(region, '')) = LOWER(${token}))`);
  }
  if (filters.year) parts.push(`(EXTRACT(YEAR FROM event_date))::int = ${add(Number(filters.year))}`);
  if (filters.cfr && !scope.cfrSection && !scope.cfrSections?.length) {
    parts.push(
      `EXISTS (
         SELECT 1 FROM jsonb_array_elements_text(cfr_sections) AS cited(section)
         WHERE cited.section ILIKE ${add(likeContains(filters.cfr))} ESCAPE '!'
       )`,
    );
  }
  if (filters.linked) {
    parts.push(`(
      (record_type = 'enforcement' AND (
        (related_incident_reports IS NOT NULL AND jsonb_typeof(related_incident_reports) = 'array' AND jsonb_array_length(related_incident_reports) > 0)
        OR (related_incident_reports IS NULL AND case_or_report_id = ANY(${add(bundledCaseIds())}::text[]))
        OR case_or_report_id = ANY(${add(verifiedMissingCaseIds())}::text[])
      ))
      OR (record_type = 'incident' AND (
        case_or_report_id = ANY(${add([...bundledIncidentIds(), ...verifiedMissingIncidentIds()])}::text[])
        OR EXISTS (
          SELECT 1
          FROM entries linked_case
          CROSS JOIN LATERAL jsonb_array_elements(linked_case.related_incident_reports) AS ref(item)
          WHERE linked_case.record_type = 'enforcement'
            AND linked_case.related_incident_reports IS NOT NULL
            AND ref.item->>'report_id' = entries.case_or_report_id
        )
      ))
    )`);
  }
  if (filters.q) {
    const token = add(likeContains(filters.q));
    const columns = [
      "opid",
      "case_or_report_id",
      "title",
      "COALESCE(summary, '')",
      "COALESCE(city, '')",
      "COALESCE(case_type, '')",
      "COALESCE(cause, '')",
      "COALESCE(commodity, '')",
      "COALESCE(facility_name, '')",
      "COALESCE(status, '')",
      "COALESCE(system_type, '')",
    ];
    const clauses = [
      sqlNameMatchClause("operator_name", token, add(nameKeyLike(filters.q))),
      ...columns.map((column) => `${column} ILIKE ${token} ESCAPE '!'`),
    ];
    parts.push(`(${clauses.join(" OR ")})`);
  }

  return { where: parts.length ? `WHERE ${parts.join(" AND ")}` : "", params };
}

function seedHome(filters: SearchFilters, page: number, opids: string[] | null, nameKeys: string[] | null): HomeDocket {
  const records = loadSeed().records;
  const scoped = recordsInOpids(records, opids);
  const nrcRecords = loadNrcSeed().records;
  const cited = new Set([...bundledIncidentIds(), ...verifiedMissingIncidentIds()]);
  const phmsaFiltered = (filters.recordType === "nrc" ? [] : filterRecords(scoped, filters)).filter((record) =>
    filters.linked ? recordParticipatesInLink(record, cited) : true,
  );
  const nrcFiltered = filterNrc(nrcRecords, filters, nameKeys);
  const paged = pageDated(
    [...phmsaFiltered.map(phmsaDatedItem), ...nrcFiltered.map(nrcDatedItem)],
    page,
  );
  const summary = summarizeRecords(hasActiveFilters(filters) ? phmsaFiltered : records);
  const nrcTotal = hasActiveFilters(filters) ? nrcFiltered.length : nrcRecords.length;
  const locations = collectLocations(records);
  return {
    source: "seed",
    summary: { ...summary, nrc: nrcTotal },
    years:
      filters.recordType === "nrc"
        ? mergeYears(
            collectYears(records),
            nrcRecords.flatMap((record) => {
              const year = Number((record.received_on ?? "").slice(0, 4));
              return Number.isInteger(year) ? [year] : [];
            }),
          )
        : collectYears(records),
    locations: {
      regions: locations.regions,
      states:
        filters.recordType === "nrc"
          ? mergeStrings(
              locations.states,
              nrcRecords.flatMap((record) => (record.state ? [record.state] : [])),
            )
          : locations.states,
    },
    records: paged.items.map((item) => item.record),
    total: paged.total,
    page: paged.page,
    nrcMatched: nrcFiltered.length,
  };
}

function seedOperatorDirectory(q: string, page: number, opids: string[] | null): OperatorDirectory {
  const needle = q.trim().toLowerCase();
  const allowed = opids ? new Set(opids) : null;
  const operators = buildOperators(loadSeed().records).filter((operator) => {
    if (allowed && !allowed.has(operator.opid)) return false;
    if (!needle) return true;
    const haystack = [operator.operator_name, operator.opid, ...operator.system_types, ...operator.states, ...operator.regions]
      .join(" ")
      .toLowerCase();
    return nameQueryHit(operator.operator_name, haystack, q);
  });
  const paged = slicePage(operators, page);
  const narrowed = Boolean(needle) || opids !== null;
  return {
    operators: paged.items,
    total: paged.total,
    page: paged.page,
    query: q.trim(),
    company: "",
    filterTotals: narrowed
      ? {
          operators: operators.length,
          enforcement: operators.reduce((sum, operator) => sum + operator.enforcement_count, 0),
          incident: operators.reduce((sum, operator) => sum + operator.incident_count, 0),
          proposed: operators.reduce((sum, operator) => sum + operator.proposed_penalty, 0),
          assessed: operators.reduce((sum, operator) => sum + operator.assessed_penalty, 0),
          assessedCases: operators.reduce((sum, operator) => sum + operator.assessed_cases, 0),
          ...directoryDamage(loadSeed().records.filter((record) => operators.some((operator) => operator.opid === record.opid))),
        }
      : null,
    source: "seed",
  };
}

function seedOperatorPage(opid: string, year: string, page: number): OperatorPageData | null {
  const records = loadSeed().records;
  const operator = buildOperators(records).find((item) => item.opid === opid);
  if (!operator) return null;
  const owned = recordsForOperator(records, opid);
  const filtered = filterRecords(owned, { ...emptyFilters(), year });
  const enforcementAll = filtered.filter((record) => record.record_type === "enforcement");
  const incidentAll = filtered.filter((record) => record.record_type === "incident");
  const assessed = tallyAssessed(enforcementAll);
  const pageCount = Math.max(1, Math.ceil(enforcementAll.length / PAGE_SIZE), Math.ceil(incidentAll.length / PAGE_SIZE));
  const safe = Math.min(page, pageCount);
  const start = (safe - 1) * PAGE_SIZE;
  return {
    operator,
    enforcement: enforcementAll.slice(start, start + PAGE_SIZE),
    incidents: incidentAll.slice(start, start + PAGE_SIZE),
    enforcementTotal: enforcementAll.length,
    incidentTotal: incidentAll.length,
    proposedPenalty: enforcementAll.reduce((sum, record) => sum + (record.proposed_penalty ?? 0), 0),
    assessedPenalty: assessed.assessed,
    assessedCases: assessed.cases,
    ...directoryDamage(incidentAll),
    sections: displayCfrSections(enforcementAll.flatMap((record) => record.cfr_sections)),
    years: collectYears(owned),
    page: safe,
    source: "seed",
  };
}

function seedCfrIndex(page: number): CfrIndexPage {
  const index = buildCfrIndex(loadSeed().records);
  const { sections, parts } = partitionCfrCitations(index);
  const paged = slicePage(sections, page);
  return {
    top: sections.slice(0, 8),
    sections: paged.items,
    parts,
    total: paged.total,
    page: paged.page,
    source: "seed",
  };
}

function seedCfrSection(param: string, year: string, page: number): CfrSectionPageData | null {
  const records = loadSeed().records;
  const match = findCfrSection(buildCfrIndex(records), param);
  if (!match) return null;
  const citingAll = recordsCiting(records, match.section);
  const citing = filterRecords(citingAll, { ...emptyFilters(), year, recordType: "enforcement" });
  const paged = slicePage(citing, page);
  const operators = new Set(citing.map((record) => record.opid));
  const assessed = tallyAssessed(citing);
  return {
    section: {
      ...match,
      count: citing.length,
      operator_count: operators.size,
      proposed_penalty: citing.reduce((sum, record) => sum + (record.proposed_penalty ?? 0), 0),
      assessed_penalty: assessed.assessed,
      assessed_cases: assessed.cases,
    },
    records: paged.items,
    total: paged.total,
    page: paged.page,
    years: collectYears(citingAll),
    alsoSpecific: isPartOnlyCitation(match.section)
      ? citing.filter((record) => hasSpecificCfrCitation(record.cfr_sections)).length
      : null,
    source: "seed",
  };
}

function mapRows(rows: EntryRow[]): PhmsaRecord[] {
  return rows.map(rowToRecord).filter((record): record is PhmsaRecord => record != null);
}

function mapOperator(row: OperatorSqlRow): OperatorSummary {
  return {
    opid: row.opid,
    operator_name: row.operator_name,
    enforcement_count: asCount(row.enforcement_count),
    incident_count: asCount(row.incident_count),
    record_count: asCount(row.record_count),
    proposed_penalty: asCount(row.proposed_penalty),
    assessed_penalty: asCount(row.assessed_penalty),
    assessed_cases: asCount(row.assessed_cases),
    system_types: stringList(row.system_types),
    states: stringList(row.states),
    regions: stringList(row.regions),
    latest_date: row.latest_date,
  };
}

function toCfrSummary(row: CfrSqlRow): CfrSectionSummary {
  return {
    section: row.section,
    part: cfrPart(row.section),
    slug: sectionSlug(row.section),
    count: asCount(row.count),
    operator_count: asCount(row.operator_count),
    proposed_penalty: asCount(row.proposed_penalty),
    assessed_penalty: asCount(row.assessed_penalty),
    assessed_cases: asCount(row.assessed_cases),
  };
}

function directoryDamage(records: PhmsaRecord[]): { propertyDamage: number; propertyDamageIncidents: number } {
  const damage = tallyPropertyDamage(records);
  return { propertyDamage: damage.amount, propertyDamageIncidents: damage.incidents };
}

function asCount(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : 0;
}

function asYear(value: unknown): number | null {
  if (value == null || value === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isInteger(number) && number >= 1900 && number <= 2100 ? number : null;
}

function numberList(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const years = new Set<number>();
  for (const item of value) {
    const year = typeof item === "number" ? item : Number(item);
    if (Number.isInteger(year) && year >= 1900 && year <= 2100) years.add(year);
  }
  return [...years].sort((a, b) => b - a);
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string => typeof item === "string" && item.trim().length > 0))].sort((a, b) =>
    a.localeCompare(b),
  );
}

function likeContains(value: string): string {
  return `%${value.replace(/[!%_]/g, (char) => `!${char}`)}%`;
}
