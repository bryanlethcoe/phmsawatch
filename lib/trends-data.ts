import { unstable_cache } from "next/cache";
import { listFamilies } from "@/lib/company-read";
import { canQueryDatabase, ensureSchemaOnce, markDatabaseDown, query } from "@/lib/db";
import { PUBLIC_REVALIDATE_SECONDS, refreshPublicData, TRENDS_TAG } from "@/lib/public-cache";
import { loadSeed } from "@/lib/seed";
import {
  isCompanyOnly,
  isUnfiltered,
  trendScope,
  type TrendScope,
  type TrendsRequest,
} from "@/lib/trends-filters";
import {
  buildTrendsSnapshot,
  normalizeCaseType,
  normalizeSystem,
  type LabeledYearRow,
  type OpidPenaltyRow,
  type DamageYearRow,
  type PenaltyYearRow,
  type SectionCountRow,
  type TrendsSnapshot,
} from "@/lib/trends";
import type { PhmsaRecord } from "@/lib/types";

export { TRENDS_TAG };

export interface TrendsFacetData {
  states: string[];
  causes: string[];
  yearMin: number;
  yearMax: number;
  dataAsOf: string | null;
}

/** Drop cached charts and the rest of the public pages after a data write. */
export function refreshTrends(): void {
  refreshPublicData();
}

const getTrendsCached = unstable_cache(computeTrendsUnfiltered, ["trends-snapshot-v6"], {
  revalidate: PUBLIC_REVALIDATE_SECONDS,
  tags: [TRENDS_TAG],
});

const getCompanyTrendsCached = unstable_cache(
  async (slug: string) => {
    const families = await listFamilies().catch(() => []);
    const family = families.find((item) => item.slug === slug) ?? null;
    if (!family) {
      return buildTrendsSnapshot({
        dataAsOf: null,
        penalties: [],
        propertyDamage: [],
        caseTypes: [],
        sections: [],
        incidents: [],
        opidPenalties: [],
        families: [],
        causes: [],
        companyChart: "members",
        enforcementFilings: 0,
        incidentFilings: 0,
      });
    }
    return computeTrends(
      trendScope({ company: slug, opid: "", state: "", system: "", yearFrom: null, yearTo: null, cause: "" }, family),
    );
  },
  ["trends-company-v1"],
  { revalidate: PUBLIC_REVALIDATE_SECONDS, tags: [TRENDS_TAG] },
);

export const getTrendsFacets = unstable_cache(loadTrendsFacets, ["trends-facets-v1"], {
  revalidate: PUBLIC_REVALIDATE_SECONDS,
  tags: [TRENDS_TAG],
});

/** Unfiltered charts. One cache entry. */
export function getTrends(): Promise<TrendsSnapshot> {
  return getTrendsCached();
}

/**
 * Filtered charts. Company-only selections use one cache entry per slug.
 * Every other combination runs live and is not stored.
 */
export async function loadTrends(request: TrendsRequest): Promise<TrendsSnapshot> {
  if (isUnfiltered(request)) return getTrendsCached();
  if (isCompanyOnly(request)) return getCompanyTrendsCached(request.company);
  const families = await listFamilies().catch(() => []);
  const family = request.company ? (families.find((item) => item.slug === request.company) ?? null) : null;
  return computeTrends(trendScope(request, family));
}

async function computeTrendsUnfiltered(): Promise<TrendsSnapshot> {
  return computeTrends(null);
}

function filters(
  scope: TrendScope | null,
  options: { alias?: string; dated: boolean; cause: boolean },
): { sql: string; params: unknown[] } {
  const column = (name: string) => (options.alias ? `${options.alias}.${name}` : name);
  const params: unknown[] = [];
  const add = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  const parts: string[] = [];
  if (options.dated) parts.push(`${column("event_date")} IS NOT NULL`);
  if (scope?.opids) {
    parts.push(scope.opids.length === 0 ? "FALSE" : `${column("opid")} = ANY(${add(scope.opids)}::text[])`);
  }
  if (scope?.state) parts.push(`${column("state")} = ${add(scope.state)}`);
  if (scope?.system) parts.push(`${column("system_type")} = ${add(scope.system)}`);
  if (scope?.yearFrom != null) parts.push(`${column("event_date")} >= make_date(${add(scope.yearFrom)}, 1, 1)`);
  if (scope?.yearTo != null) parts.push(`${column("event_date")} < make_date(${add(scope.yearTo + 1)}, 1, 1)`);
  if (options.cause && scope?.cause) parts.push(`${column("cause")} = ${add(scope.cause)}`);
  return { sql: parts.length > 0 ? parts.join(" AND ") : "TRUE", params };
}

async function computeTrends(scope: TrendScope | null): Promise<TrendsSnapshot> {
  if (scope?.opids && scope.opids.length === 0) {
    return buildTrendsSnapshot({
      dataAsOf: null,
      penalties: [],
      propertyDamage: [],
      caseTypes: [],
      sections: [],
      incidents: [],
      opidPenalties: [],
      families: [],
      causes: [],
      operators: scope.operators,
      companyChart: scope.companyChart,
      causeMinimum: scope.cause ? 1 : 3,
      enforcementFilings: 0,
      incidentFilings: 0,
    });
  }
  if (canQueryDatabase()) {
    try {
      await ensureSchemaOnce();
      const penaltiesWhere = filters(scope, { dated: true, cause: false });
      const damageWhere = filters(scope, { dated: true, cause: true });
      const casesWhere = filters(scope, { dated: true, cause: false });
      const sectionsWhere = filters(scope, { alias: "e", dated: false, cause: false });
      const incidentsWhere = filters(scope, { dated: true, cause: true });
      const opidsWhere = filters(scope, { dated: false, cause: false });
      const causesWhere = filters(scope, { dated: false, cause: true });
      const countsWhere = filters(scope, { dated: false, cause: false });
      const incidentCount = scope?.cause
        ? `count(*) FILTER (WHERE record_type = 'incident' AND cause = $${countsWhere.params.length + 1})::int AS incident`
        : `count(*) FILTER (WHERE record_type = 'incident')::int AS incident`;
      const countParams = scope?.cause ? [...countsWhere.params, scope.cause] : countsWhere.params;
      const [penalties, propertyDamage, caseTypes, sections, incidents, opids, causes, asOf, families, counts] = await Promise.all([
        query<PenaltyYearRow>(
          `SELECT (EXTRACT(YEAR FROM event_date))::int AS year,
                  COALESCE(SUM(proposed_penalty), 0)::float8 AS proposed,
                  COALESCE(SUM(assessed_penalty) FILTER (WHERE assessed_penalty IS NOT NULL), 0)::float8 AS assessed
           FROM entries
           WHERE record_type = 'enforcement' AND ${penaltiesWhere.sql}
           GROUP BY 1`,
          penaltiesWhere.params,
        ),
        query<DamageYearRow>(
          `SELECT (EXTRACT(YEAR FROM event_date))::int AS year,
                  COALESCE(SUM(property_damage) FILTER (WHERE property_damage IS NOT NULL), 0)::float8 AS amount,
                  count(*) FILTER (WHERE property_damage IS NOT NULL)::int AS incidents
           FROM entries
           WHERE record_type = 'incident' AND ${damageWhere.sql}
           GROUP BY 1`,
          damageWhere.params,
        ),
        query<{ year: number; label: string; count: number }>(
          `SELECT (EXTRACT(YEAR FROM event_date))::int AS year,
                  COALESCE(case_type, '') AS label,
                  count(*)::int AS count
           FROM entries
           WHERE record_type = 'enforcement' AND ${casesWhere.sql}
           GROUP BY 1, 2`,
          casesWhere.params,
        ),
        query<SectionCountRow>(
          `SELECT cited.section AS section, count(*)::int AS count
           FROM entries e
           CROSS JOIN LATERAL jsonb_array_elements_text(e.cfr_sections) AS cited(section)
           WHERE record_type = 'enforcement' AND ${sectionsWhere.sql} AND btrim(cited.section) <> ''
           GROUP BY 1`,
          sectionsWhere.params,
        ),
        query<{ year: number; label: string; count: number }>(
          `SELECT (EXTRACT(YEAR FROM event_date))::int AS year,
                  COALESCE(system_type, '') AS label,
                  count(*)::int AS count
           FROM entries
           WHERE record_type = 'incident' AND ${incidentsWhere.sql}
           GROUP BY 1, 2`,
          incidentsWhere.params,
        ),
        query<OpidPenaltyRow>(
          `SELECT opid,
                  (array_agg(operator_name ORDER BY event_date DESC NULLS LAST))[1] AS name,
                  COALESCE(SUM(proposed_penalty), 0)::float8 AS proposed,
                  COALESCE(SUM(assessed_penalty) FILTER (WHERE assessed_penalty IS NOT NULL), 0)::float8 AS assessed
           FROM entries
           WHERE record_type = 'enforcement' AND ${opidsWhere.sql}
           GROUP BY opid`,
          opidsWhere.params,
        ),
        // Incident filings only. amount is reported total cost, not an enforcement penalty.
        query<{ cause: string; count: number; amount: number }>(
          `SELECT COALESCE(cause, '') AS cause,
                  count(*)::int AS count,
                  COALESCE(SUM(property_damage) FILTER (WHERE property_damage IS NOT NULL), 0)::float8 AS amount
           FROM entries
           WHERE record_type = 'incident' AND ${causesWhere.sql}
           GROUP BY 1`,
          causesWhere.params,
        ),
        query<{ data_as_of: string | null }>(
          `SELECT data_as_of
           FROM entries
           WHERE data_as_of IS NOT NULL AND btrim(data_as_of) <> ''
           GROUP BY data_as_of
           ORDER BY count(*) DESC
           LIMIT 1`,
        ),
        listFamilies(),
        query<{ enforcement: number; incident: number }>(
          `SELECT count(*) FILTER (WHERE record_type = 'enforcement')::int AS enforcement,
                  ${incidentCount}
           FROM entries
           WHERE record_type IN ('enforcement', 'incident') AND ${countsWhere.sql}`,
          countParams,
        ),
      ]);
      return buildTrendsSnapshot({
        dataAsOf: asOf[0]?.data_as_of ?? null,
        penalties,
        propertyDamage,
        caseTypes: caseTypes.map((row) => ({ year: row.year, label: row.label, count: row.count })),
        sections,
        incidents: incidents.map((row) => ({ year: row.year, label: row.label, count: row.count })),
        opidPenalties: opids,
        families,
        causes,
        operators: scope?.operators ?? null,
        companyChart: scope?.companyChart,
        causeMinimum: scope?.cause ? 1 : 3,
        enforcementFilings: counts[0]?.enforcement ?? 0,
        incidentFilings: counts[0]?.incident ?? 0,
      });
    } catch (error) {
      markDatabaseDown();
      console.error("[phmsawatch] trends aggregate failed", error instanceof Error ? error.message : error);
    }
  }
  return trendsFromSeed(scope);
}

async function loadTrendsFacets(): Promise<TrendsFacetData> {
  if (canQueryDatabase()) {
    try {
      await ensureSchemaOnce();
      const [states, causes, years, asOf] = await Promise.all([
        query<{ state: string }>(
          `SELECT state FROM entries WHERE state IS NOT NULL AND btrim(state) <> '' GROUP BY 1 ORDER BY 1`,
        ),
        query<{ cause: string }>(
          `SELECT cause FROM entries
           WHERE record_type = 'incident' AND cause IS NOT NULL AND btrim(cause) <> ''
           GROUP BY 1 ORDER BY 1`,
        ),
        query<{ year_min: number | null; year_max: number | null }>(
          `SELECT min((EXTRACT(YEAR FROM event_date))::int) AS year_min,
                  max((EXTRACT(YEAR FROM event_date))::int) AS year_max
           FROM entries WHERE event_date IS NOT NULL`,
        ),
        query<{ data_as_of: string | null }>(
          `SELECT data_as_of FROM entries
           WHERE data_as_of IS NOT NULL AND btrim(data_as_of) <> ''
           GROUP BY data_as_of ORDER BY count(*) DESC LIMIT 1`,
        ),
      ]);
      return {
        states: states.map((row) => row.state),
        causes: causes.map((row) => row.cause),
        yearMin: years[0]?.year_min ?? 2002,
        yearMax: years[0]?.year_max ?? new Date().getUTCFullYear(),
        dataAsOf: asOf[0]?.data_as_of ?? null,
      };
    } catch (error) {
      markDatabaseDown();
      console.error("[phmsawatch] trends facets failed", error instanceof Error ? error.message : error);
    }
  }
  return facetsFromSeed();
}

function facetsFromSeed(): TrendsFacetData {
  const states = new Set<string>();
  const causes = new Set<string>();
  let yearMin = 2100;
  let yearMax = 1900;
  let dataAsOf: string | null = null;
  for (const record of loadSeed().records) {
    if (record.data_as_of) dataAsOf = record.data_as_of;
    if (record.state?.trim()) states.add(record.state.trim());
    if (record.record_type === "incident" && record.cause?.trim()) causes.add(record.cause.trim());
    const year = Number((record.date ?? "").slice(0, 4));
    if (Number.isInteger(year)) {
      yearMin = Math.min(yearMin, year);
      yearMax = Math.max(yearMax, year);
    }
  }
  return {
    states: [...states].sort((a, b) => a.localeCompare(b)),
    causes: [...causes].sort((a, b) => a.localeCompare(b)),
    yearMin: yearMin === 2100 ? 2002 : yearMin,
    yearMax: yearMax === 1900 ? new Date().getUTCFullYear() : yearMax,
    dataAsOf,
  };
}

function recordYear(record: PhmsaRecord): number | null {
  const year = Number((record.date ?? "").slice(0, 4));
  return Number.isInteger(year) ? year : null;
}

function inScope(record: PhmsaRecord, scope: TrendScope | null, options: { cause: boolean }): boolean {
  if (!scope) return true;
  if (scope.opids && !scope.opids.includes(record.opid)) return false;
  if (scope.state && (record.state ?? "") !== scope.state) return false;
  if (scope.system && (record.system_type ?? "") !== scope.system) return false;
  if (scope.yearFrom != null || scope.yearTo != null) {
    const year = recordYear(record);
    if (year == null) return false;
    if (scope.yearFrom != null && year < scope.yearFrom) return false;
    if (scope.yearTo != null && year > scope.yearTo) return false;
  }
  if (options.cause && scope.cause && (record.cause ?? "").replace(/\s+/g, " ").trim() !== scope.cause) return false;
  return true;
}

async function trendsFromSeed(scope: TrendScope | null): Promise<TrendsSnapshot> {
  const families = await listFamilies().catch(() => []);
  const records = loadSeed().records;
  const penalties = new Map<number, PenaltyYearRow>();
  const propertyDamage = new Map<number, DamageYearRow>();
  const caseTypes: LabeledYearRow[] = [];
  const sections = new Map<string, number>();
  const incidents: LabeledYearRow[] = [];
  const opids = new Map<string, OpidPenaltyRow>();
  const causes = new Map<string, { count: number; amount: number }>();
  let dataAsOf: string | null = null;
  let enforcementFilings = 0;
  let incidentFilings = 0;
  for (const record of records) {
    if (record.data_as_of) dataAsOf = record.data_as_of;
    const year = recordYear(record);
    if (record.record_type === "enforcement") {
      if (!inScope(record, scope, { cause: false })) continue;
      enforcementFilings += 1;
      if (year != null) {
        const current = penalties.get(year) ?? { year, proposed: 0, assessed: 0 };
        current.proposed += record.proposed_penalty ?? 0;
        if (record.assessed_penalty != null) current.assessed += record.assessed_penalty;
        penalties.set(year, current);
        caseTypes.push({ year, label: normalizeCaseType(record.case_type), count: 1 });
      }
      const row = opids.get(record.opid) ?? { opid: record.opid, name: record.operator_name, proposed: 0, assessed: 0 };
      row.proposed += record.proposed_penalty ?? 0;
      if (record.assessed_penalty != null) row.assessed += record.assessed_penalty;
      if (record.operator_name) row.name = record.operator_name;
      opids.set(record.opid, row);
      for (const section of record.cfr_sections) sections.set(section, (sections.get(section) ?? 0) + 1);
    } else if (record.record_type === "incident") {
      if (!inScope(record, scope, { cause: true })) continue;
      incidentFilings += 1;
      if (year != null) incidents.push({ year, label: normalizeSystem(record.system_type), count: 1 });
      const cause = record.cause ?? "";
      const causeRow = causes.get(cause) ?? { count: 0, amount: 0 };
      causeRow.count += 1;
      if (record.property_damage != null) causeRow.amount += record.property_damage;
      causes.set(cause, causeRow);
      if (year != null && record.property_damage != null) {
        const current = propertyDamage.get(year) ?? { year, amount: 0, incidents: 0 };
        current.amount += record.property_damage;
        current.incidents += 1;
        propertyDamage.set(year, current);
      }
    }
  }
  return buildTrendsSnapshot({
    dataAsOf,
    penalties: [...penalties.values()],
    propertyDamage: [...propertyDamage.values()],
    caseTypes,
    sections: [...sections.entries()].map(([section, count]) => ({ section, count })),
    incidents,
    opidPenalties: [...opids.values()],
    families,
    causes: [...causes.entries()].map(([cause, stat]) => ({ cause, count: stat.count, amount: stat.amount })),
    operators: scope?.operators ?? null,
    companyChart: scope?.companyChart,
    causeMinimum: scope?.cause ? 1 : 3,
    enforcementFilings,
    incidentFilings,
  });
}
