import { cache } from "react";
import { companyKey } from "@/lib/company-name";
import { nameSearchKey, nameSearchMatches, sqlNameSearchKey } from "@/lib/name-search";
import { canQueryDatabase, ensureSchemaOnce, markDatabaseDown, query, rowToRecord, ENTRY_SELECT_LIST, type EntryRow } from "@/lib/db";
import type { DatedDocketItem } from "@/lib/docket";
import { examplePhmsaIds } from "@/lib/nrc-examples";
import { loadNrcSeed } from "@/lib/nrc-seed";
import { NRC_LIST_COLUMNS, countNrcReports, rowToNrc } from "@/lib/nrc-store";
import { PAGE_SIZE, slicePage } from "@/lib/paging";
import { remember } from "@/lib/public-cache";
import { buildOperators } from "@/lib/records";
import { loadSeed } from "@/lib/seed";
import type { NrcReport, PhmsaRecord, SearchFilters } from "@/lib/types";

/**
 * NRC joins the home and browse list only when the viewer picks the NRC record
 * type. A search for an NRC report number still reaches that notification without
 * the filter. The default list, including a year or state filter with no record
 * type, stays PHMSA enforcement and incidents.
 */
export function nrcBrowseEligible(filters: SearchFilters): boolean {
  if (filters.recordType === "enforcement" || filters.recordType === "incident") return false;
  if (filters.systemType || filters.cfr || filters.linked) return false;
  if (filters.recordType === "nrc") return true;
  return nrcNumberQuery(filters.q);
}

/** A full NRC SEQNOS, 6 to 8 digits, not a company name or a short fragment. */
export function nrcNumberQuery(q: string): boolean {
  return /^\d{6,8}$/.test(q.trim());
}

export interface NrcMatchPage {
  records: NrcReport[];
  total: number;
  page: number;
  years: number[];
}

/** True when the NRC table has rows. False uses the bundled CY26 extract. Null means the database could not be read. */
export const nrcStored = cache(async (): Promise<boolean | null> => {
  if (!canQueryDatabase()) return null;
  try {
    await ensureSchemaOnce();
    return await remember(["nrc-stored-v1"], async () => (await countNrcReports()) > 0);
  } catch (error) {
    markDatabaseDown();
    console.error("[phmsawatch] nrc count failed", error instanceof Error ? error.message : error);
    return null;
  }
});

export async function getNrcReport(seqnos: string): Promise<NrcReport | null> {
  const stored = await nrcStored();
  if (stored) {
    return remember(["nrc-report-v1", seqnos], async () => {
      const rows = await query<Record<string, unknown>>(`SELECT * FROM nrc_reports WHERE seqnos = $1`, [seqnos]);
      return rows[0] ? rowToNrc(rows[0], true) : null;
    });
  }
  return loadNrcSeed().records.find((record) => record.seqnos === seqnos) ?? null;
}

export async function nrcSeqnosPresent(seqnos: string[]): Promise<Set<string>> {
  const wanted = [...new Set(seqnos.filter(Boolean))];
  if (wanted.length === 0) return new Set();
  const stored = await nrcStored();
  if (stored) {
    const rows = await query<{ seqnos: string }>(`SELECT seqnos FROM nrc_reports WHERE seqnos = ANY($1::text[])`, [wanted]);
    return new Set(rows.map((row) => row.seqnos));
  }
  const known = new Set(loadNrcSeed().records.map((record) => record.seqnos));
  return new Set(wanted.filter((id) => known.has(id)));
}

export async function listNrcForBrowse(
  filters: SearchFilters,
  limit: number,
  nameKeys: string[] | null = null,
  offset = 0,
): Promise<NrcReport[]> {
  if (!nrcBrowseEligible(filters) || limit <= 0) return [];
  const start = Math.max(0, offset);
  const stored = await nrcStored();
  if (stored) return queryNrc(filters, limit, nameKeys, start);
  return filterNrc(loadNrcSeed().records, filters, nameKeys).slice(start, start + limit);
}

export async function countNrcForBrowse(filters: SearchFilters, nameKeys: string[] | null = null): Promise<number> {
  if (!nrcBrowseEligible(filters)) return 0;
  const stored = await nrcStored();
  if (stored) {
    const { where, params } = nrcWhere(filters, nameKeys);
    const rows = await query<{ n: number }>(`SELECT count(*)::int AS n FROM nrc_reports ${where}`, params);
    return rows[0]?.n ?? 0;
  }
  return filterNrc(loadNrcSeed().records, filters, nameKeys).length;
}

export async function nrcBrowseFacets(): Promise<{ years: number[]; states: string[] }> {
  const stored = await nrcStored();
  if (stored) {
    const rows = await query<{ years: unknown; states: unknown }>(
      `SELECT
         COALESCE(ARRAY_AGG(DISTINCT (EXTRACT(YEAR FROM received_on))::int) FILTER (WHERE received_on IS NOT NULL), '{}') AS years,
         COALESCE(ARRAY_AGG(DISTINCT state) FILTER (WHERE state IS NOT NULL AND btrim(state) <> ''), '{}') AS states
       FROM nrc_reports`,
    );
    return { years: numberList(rows[0]?.years), states: stringList(rows[0]?.states) };
  }
  return facetsFrom(loadNrcSeed().records);
}

export async function countAllNrc(): Promise<number> {
  const stored = await nrcStored();
  if (stored) return countNrcReports();
  return loadNrcSeed().records.length;
}

export async function recentNrc(since: string, limit: number): Promise<NrcReport[]> {
  const stored = await nrcStored();
  if (stored) {
    const rows = await query<Record<string, unknown>>(
      `SELECT ${NRC_LIST_COLUMNS} FROM nrc_reports
       WHERE received_on >= $1::date
       ORDER BY received_on DESC, seqnos ASC
       LIMIT $2`,
      [since, limit],
    );
    return rows.map((row) => rowToNrc(row, false)).filter((record): record is NrcReport => record != null);
  }
  return loadNrcSeed()
    .records.filter((record) => (record.received_on ?? "") >= since)
    .sort((a, b) => (b.received_on ?? "").localeCompare(a.received_on ?? "") || a.seqnos.localeCompare(b.seqnos))
    .slice(0, limit);
}

export async function uniqueOperatorForCompany(company: string | null): Promise<{ opid: string; operator_name: string } | null> {
  const key = companyKey(company);
  if (!key) return null;
  const names = await operatorNames();
  const matches = names.filter((operator) => companyKey(operator.operator_name) === key);
  if (matches.length !== 1) return null;
  return matches[0] ?? null;
}

export async function nrcForOperator(operatorName: string, opid: string, year: string, page: number): Promise<NrcMatchPage | null> {
  const key = companyKey(operatorName);
  if (!key) return null;
  const owners = (await operatorKeyIndex()).get(key) ?? [];
  if (owners.length !== 1 || owners[0] !== opid) return null;
  const stored = await nrcStored();
  if (stored) {
    return remember(["nrc-operator-v1", key, opid, year, String(page)], () => nrcOperatorPage(key, year, page));
  }
  const matched = loadNrcSeed().records.filter((record) => record.company_key === key);
  if (matched.length === 0) return null;
  const filtered = year ? matched.filter((record) => (record.received_on ?? "").startsWith(year)) : matched;
  const paged = slicePage(
    [...filtered].sort((a, b) => (b.received_on ?? "").localeCompare(a.received_on ?? "") || a.seqnos.localeCompare(b.seqnos)),
    page,
  );
  return { records: paged.items, total: paged.total, page: paged.page, years: facetsFrom(matched).years };
}

export async function phmsaIncidentsForNrc(seqnos: string): Promise<PhmsaRecord[]> {
  const exampleIds = examplePhmsaIds(seqnos);
  if (canQueryDatabase()) {
    try {
      const matched = await remember(["nrc-phmsa-v1", seqnos], () => phmsaIncidentsFromDatabase(seqnos, exampleIds));
      if (matched) return matched;
    } catch (error) {
      markDatabaseDown();
      console.error("[phmsawatch] nrc phmsa links failed", error instanceof Error ? error.message : error);
    }
  }
  return seedIncidentsForNrc(seqnos);
}

async function phmsaIncidentsFromDatabase(seqnos: string, exampleIds: string[]): Promise<PhmsaRecord[] | null> {
  await ensureSchemaOnce();
  const rows = await query<EntryRow>(
    `SELECT ${ENTRY_SELECT_LIST}, nrc_report_numbers FROM entries
     WHERE record_type = 'incident'
       AND (
         nrc_report_numbers @> ARRAY[$1]::text[]
         OR ($3::boolean AND case_or_report_id = ANY($2::text[]))
       )
     ORDER BY event_date DESC NULLS LAST, case_or_report_id ASC`,
    [seqnos, exampleIds, exampleIds.length > 0],
  );
  const records = rows.map(rowToRecord).filter((record): record is PhmsaRecord => record != null);
  if (records.length > 0 || (await query<{ n: number }>(`SELECT count(*)::int AS n FROM entries`))[0]?.n) {
    return records.filter((record) => linkedToSeqnos(record, seqnos));
  }
  return null;
}

async function nrcOperatorPage(key: string, year: string, page: number): Promise<NrcMatchPage | null> {
  const yearNumber = year ? Number(year) : null;
  const [counts, yearRows, first] = await Promise.all([
    query<{ n: number }>(
      `SELECT count(*)::int AS n FROM nrc_reports
       WHERE company_key = $1 AND ($2::int IS NULL OR (EXTRACT(YEAR FROM received_on))::int = $2)`,
      [key, yearNumber],
    ),
    query<{ years: unknown }>(
      `SELECT COALESCE(ARRAY_AGG(DISTINCT (EXTRACT(YEAR FROM received_on))::int) FILTER (WHERE received_on IS NOT NULL), '{}') AS years
       FROM nrc_reports WHERE company_key = $1`,
      [key],
    ),
    query<Record<string, unknown>>(
      `SELECT ${NRC_LIST_COLUMNS} FROM nrc_reports
       WHERE company_key = $1 AND ($2::int IS NULL OR (EXTRACT(YEAR FROM received_on))::int = $2)
       ORDER BY received_on DESC NULLS LAST, seqnos ASC
       LIMIT ${PAGE_SIZE} OFFSET $3`,
      [key, yearNumber, Math.max(0, page - 1) * PAGE_SIZE],
    ),
  ]);
  const total = counts[0]?.n ?? 0;
  const years = numberList(yearRows[0]?.years);
  if (total === 0 && years.length === 0) return null;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safe = Math.min(page, pageCount);
  const rows =
    safe === page
      ? first
      : await query<Record<string, unknown>>(
          `SELECT ${NRC_LIST_COLUMNS} FROM nrc_reports
           WHERE company_key = $1 AND ($2::int IS NULL OR (EXTRACT(YEAR FROM received_on))::int = $2)
           ORDER BY received_on DESC NULLS LAST, seqnos ASC
           LIMIT ${PAGE_SIZE} OFFSET $3`,
          [key, yearNumber, (safe - 1) * PAGE_SIZE],
        );
  return {
    records: rows.map((row) => rowToNrc(row, false)).filter((record): record is NrcReport => record != null),
    total,
    page: safe,
    years,
  };
}

function seedIncidentsForNrc(seqnos: string): PhmsaRecord[] {
  return loadSeed()
    .records.filter((record) => record.record_type === "incident" && linkedToSeqnos(record, seqnos))
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
}

export function nrcDatedItem(record: NrcReport): DatedDocketItem {
  return { date: record.received_on ?? "", id: record.seqnos, record };
}

const operatorKeyIndex = cache(async (): Promise<Map<string, string[]>> => {
  const names = await operatorNames();
  const index = new Map<string, string[]>();
  for (const operator of names) {
    const key = companyKey(operator.operator_name);
    if (!key) continue;
    const list = index.get(key);
    if (list) list.push(operator.opid);
    else index.set(key, [operator.opid]);
  }
  return index;
});

async function operatorNames(): Promise<{ opid: string; operator_name: string }[]> {
  if (canQueryDatabase()) {
    try {
      await ensureSchemaOnce();
      const rows = await remember(["operator-names-v1"], () =>
        query<{ opid: string; operator_name: string }>(
          `SELECT opid, MODE() WITHIN GROUP (ORDER BY operator_name) AS operator_name FROM entries GROUP BY opid`,
        ),
      );
      if (rows.length > 0) return rows;
    } catch (error) {
      markDatabaseDown();
      console.error("[phmsawatch] operator name index failed", error instanceof Error ? error.message : error);
    }
  }
  return buildOperators(loadSeed().records).map((operator) => ({
    opid: operator.opid,
    operator_name: operator.operator_name,
  }));
}

function linkedToSeqnos(record: PhmsaRecord, seqnos: string): boolean {
  if (record.nrc_report_numbers == null) return examplePhmsaIds(seqnos).includes(record.case_or_report_id);
  return record.nrc_report_numbers.includes(seqnos);
}

async function queryNrc(filters: SearchFilters, limit: number, nameKeys: string[] | null, offset = 0): Promise<NrcReport[]> {
  const { where, params } = nrcWhere(filters, nameKeys);
  const rows = await query<Record<string, unknown>>(
    `SELECT ${NRC_LIST_COLUMNS} FROM nrc_reports ${where}
     ORDER BY received_on DESC NULLS LAST, seqnos ASC
     LIMIT ${limit} OFFSET ${offset}`,
    params,
  );
  return rows.map((row) => rowToNrc(row, false)).filter((record): record is NrcReport => record != null);
}

function nrcWhere(filters: SearchFilters, nameKeys: string[] | null = null): { where: string; params: unknown[] } {
  const params: unknown[] = [];
  const parts: string[] = [];
  const add = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  if (filters.year) parts.push(`(EXTRACT(YEAR FROM received_on))::int = ${add(Number(filters.year))}`);
  if (filters.location) parts.push(`LOWER(COALESCE(state, '')) = LOWER(${add(filters.location)})`);
  if (nameKeys) {
    parts.push(nameKeys.length === 0 ? "FALSE" : `company_key = ANY(${add(nameKeys)}::text[])`);
  }
  if (filters.q) {
    const token = add(likeContains(filters.q));
    const nameKey = nameSearchKey(filters.q);
    const nameClause = nameKey
      ? `OR ${sqlNameSearchKey("COALESCE(responsible_company, '')")} LIKE ${add(`%${nameKey}%`)}`
      : "";
    parts.push(`(
      seqnos ILIKE ${token} ESCAPE '!'
      OR COALESCE(responsible_company, '') ILIKE ${token} ESCAPE '!'
      ${nameClause}
      OR COALESCE(city, '') ILIKE ${token} ESCAPE '!'
      OR COALESCE(county, '') ILIKE ${token} ESCAPE '!'
      OR COALESCE(state, '') ILIKE ${token} ESCAPE '!'
      OR COALESCE(incident_type, '') ILIKE ${token} ESCAPE '!'
      OR COALESCE(incident_cause, '') ILIKE ${token} ESCAPE '!'
      OR COALESCE(description, '') ILIKE ${token} ESCAPE '!'
      OR COALESCE(platform_rig_name, '') ILIKE ${token} ESCAPE '!'
      OR COALESCE(ocsg_number, '') ILIKE ${token} ESCAPE '!'
      OR COALESCE(location_area, '') ILIKE ${token} ESCAPE '!'
      OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(materials) AS material
        WHERE COALESCE(material->>'name', '') ILIKE ${token} ESCAPE '!'
      )
    )`);
  }
  return { where: parts.length ? `WHERE ${parts.join(" AND ")}` : "", params };
}

export function filterNrc(records: NrcReport[], filters: SearchFilters, nameKeys: string[] | null = null): NrcReport[] {
  if (!nrcBrowseEligible(filters)) return [];
  const q = filters.q.trim().toLowerCase();
  const location = filters.location.trim().toLowerCase();
  const keys = nameKeys ? new Set(nameKeys) : null;
  return records
    .filter((record) => {
      if (keys && (!record.company_key || !keys.has(record.company_key))) return false;
      if (filters.year && (record.received_on ?? "").slice(0, 4) !== filters.year) return false;
      if (location && (record.state ?? "").toLowerCase() !== location) return false;
      if (!q) return true;
      const haystack = [
        record.seqnos,
        record.responsible_company,
        record.city,
        record.county,
        record.state,
        record.incident_type,
        record.incident_cause,
        record.description,
        record.platform_rig_name,
        record.ocsg_number,
        record.location_area,
        ...record.materials.map((material) => material.name),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q) || nameSearchMatches(record.responsible_company, filters.q);
    })
    .sort((a, b) => (b.received_on ?? "").localeCompare(a.received_on ?? "") || a.seqnos.localeCompare(b.seqnos));
}

function facetsFrom(records: NrcReport[]): { years: number[]; states: string[] } {
  const years = new Set<number>();
  const states = new Set<string>();
  for (const record of records) {
    const year = Number((record.received_on ?? "").slice(0, 4));
    if (Number.isInteger(year) && year >= 1900 && year <= 2100) years.add(year);
    if (record.state) states.add(record.state);
  }
  return {
    years: [...years].sort((a, b) => b - a),
    states: [...states].sort((a, b) => a.localeCompare(b)),
  };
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
