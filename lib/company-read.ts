import { readFileSync } from "node:fs";
import path from "node:path";
import { cache } from "react";
import type { CompanyFamily } from "@/lib/company-families";
import { companyKey } from "@/lib/company-name";
import { anyNameQueryHit } from "@/lib/name-search";
import { canQueryDatabase, ensureSchemaOnce, markDatabaseDown, query, rowToRecord, ENTRY_SELECT_LIST, type EntryRow } from "@/lib/db";
import { loadNrcSeed } from "@/lib/nrc-seed";
import { nrcStored } from "@/lib/nrc-read";
import { NRC_LIST_COLUMNS, rowToNrc } from "@/lib/nrc-store";
import { PAGE_SIZE } from "@/lib/paging";
import { PUBLIC_CACHE_PAGE_LIMIT, remember } from "@/lib/public-cache";
import type { NrcReport, PhmsaRecord } from "@/lib/types";

export interface CompanySeedFile {
  data_as_of: string | null;
  source_url: string;
  source_page: string;
  rule: string;
  families: CompanyFamily[];
}

export interface CompanySummary {
  slug: string;
  display_name: string;
  opid_count: number;
  incidents: number;
  enforcement: number;
}

export interface CompanyYearCount {
  year: number;
  incidents: number;
  enforcement: number;
  nrc: number;
}

export interface CompanyPageData {
  family: CompanyFamily;
  dataAsOf: string | null;
  sourcePage: string;
  incidents: number;
  enforcement: number;
  proposedPenalty: number;
  assessedPenalty: number;
  assessedCases: number;
  propertyDamage: number;
  propertyDamageIncidents: number;
  nrcTotal: number;
  years: CompanyYearCount[];
  incidentRecords: PhmsaRecord[];
  enforcementRecords: PhmsaRecord[];
  nrcRecords: NrcReport[];
  page: number;
  nrcPage: number;
}

const seedFile = cache((): CompanySeedFile => {
  const file = path.join(process.cwd(), "data", "company-families.json");
  return JSON.parse(readFileSync(file, "utf8")) as CompanySeedFile;
});

const catalog = cache(async (): Promise<{ families: CompanyFamily[]; dataAsOf: string | null; sourcePage: string }> => {
  const seed = seedFile();
  const stored = await familiesFromDatabase();
  if (stored && stored.length > 0) {
    return { families: stored, dataAsOf: (await storedAsOf()) ?? seed.data_as_of, sourcePage: seed.source_page };
  }
  return { families: seed.families, dataAsOf: seed.data_as_of, sourcePage: seed.source_page };
});

/** Display name, slug, and member names used when a search compares a company family. */
export function familySearchNames(family: {
  display_name: string;
  slug: string;
  members: Array<{ name: string | null }>;
}): Array<string | null> {
  return [family.display_name, family.slug, ...family.members.map((member) => member.name)];
}

/** Company directory match: plain substring, OpID, or the shared name key. */
export function familiesMatchingQuery(families: CompanyFamily[], q: string): CompanyFamily[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return families;
  return families.filter((family) => {
    if (anyNameQueryHit(familySearchNames(family), q)) return true;
    return family.members.some((member) => member.opid === needle);
  });
}

export async function listCompanies(
  q: string,
  page: number,
): Promise<{ companies: CompanySummary[]; total: number; page: number; dataAsOf: string | null }> {
  const load = () => listCompaniesUncached(q, page);
  if (!canQueryDatabase() || q.trim() !== "" || page < 1 || page > PUBLIC_CACHE_PAGE_LIMIT) return load();
  return remember(["companies-v2", q.trim().toLowerCase(), String(page)], load);
}

async function listCompaniesUncached(
  q: string,
  page: number,
): Promise<{ companies: CompanySummary[]; total: number; page: number; dataAsOf: string | null }> {
  const { families, dataAsOf } = await catalog();
  const matched = familiesMatchingQuery(families, q);
  const counts = await filingCounts(matched.flatMap((family) => family.members.map((member) => member.opid)));
  const companies = matched
    .map((family) => {
      let incidents = 0;
      let enforcement = 0;
      for (const member of family.members) {
        const count = counts.get(member.opid);
        incidents += count?.incident ?? 0;
        enforcement += count?.enforcement ?? 0;
      }
      return { slug: family.slug, display_name: family.display_name, opid_count: family.opid_count, incidents, enforcement };
    })
    .sort((a, b) => b.incidents - a.incidents || b.enforcement - a.enforcement || a.display_name.localeCompare(b.display_name));
  const pageCount = Math.max(1, Math.ceil(companies.length / PAGE_SIZE));
  const safe = Math.min(Math.max(1, page), pageCount);
  const start = (safe - 1) * PAGE_SIZE;
  return { companies: companies.slice(start, start + PAGE_SIZE), total: companies.length, page: safe, dataAsOf };
}

export async function getCompanyPage(slug: string, page: number, nrcPage: number): Promise<CompanyPageData | null> {
  const { families, dataAsOf, sourcePage } = await catalog();
  const family = families.find((item) => item.slug === slug);
  if (!family) return null;
  const loaded = await remember(["company-page-v2", slug, String(page), String(nrcPage)], () =>
    loadCompanyPage(family, page, nrcPage),
  );
  return { family, dataAsOf, sourcePage, ...loaded };
}

export async function companyForOpid(opid: string): Promise<{ slug: string; display_name: string; opid_count: number } | null> {
  const { families } = await catalog();
  for (const family of families) {
    if (family.members.some((member) => member.opid === opid && !member.excluded)) {
      return { slug: family.slug, display_name: family.display_name, opid_count: family.opid_count };
    }
  }
  return null;
}

export async function companySlugs(): Promise<string[]> {
  const { families } = await catalog();
  return families.map((family) => family.slug);
}

export async function listFamilies(): Promise<CompanyFamily[]> {
  const { families } = await catalog();
  return families;
}

export interface CompanyChoice {
  slug: string;
  display_name: string;
}

export interface CompanyScope {
  displayName: string;
  opids: string[];
  nameKeys: string[];
}

/** Names for the company filter. One catalog read. */
export const companyChoices = cache(async (): Promise<CompanyChoice[]> => {
  const { families } = await catalog();
  return families
    .filter((family) => family.members.some((member) => !member.excluded))
    .map((family) => ({ slug: family.slug, display_name: family.display_name }))
    .sort((a, b) => a.display_name.localeCompare(b.display_name));
});

/**
 * OpIDs and NRC name keys for one company family.
 * Null slug means no company filter. An unknown slug returns an empty scope.
 */
export const companyScope = cache(async (slug: string): Promise<CompanyScope | null> => {
  const trimmed = slug.trim();
  if (!trimmed) return null;
  const { families } = await catalog();
  const family = families.find((item) => item.slug === trimmed);
  if (!family) return { displayName: "", opids: [], nameKeys: [] };
  const members = family.members.filter((member) => !member.excluded);
  const keys = new Set<string>();
  const displayKey = companyKey(family.display_name);
  if (displayKey) keys.add(displayKey);
  for (const member of members) {
    const key = companyKey(member.name);
    if (key) keys.add(key);
  }
  return { displayName: family.display_name, opids: members.map((member) => member.opid), nameKeys: [...keys] };
});

async function loadCompanyPage(
  family: CompanyFamily,
  page: number,
  nrcPage: number,
): Promise<Omit<CompanyPageData, "family" | "dataAsOf" | "sourcePage">> {
  const opids = family.members.map((member) => member.opid);
  const [totals, years, incidents, enforcement, nrc] = await Promise.all([
    filingTotals(opids),
    yearCounts(opids, family),
    recordPage(opids, "incident", page),
    recordPage(opids, "enforcement", page),
    nrcPageFor(family, nrcPage),
  ]);
  const pageCount = Math.max(1, Math.ceil(totals.incident / PAGE_SIZE), Math.ceil(totals.enforcement / PAGE_SIZE));
  return {
    incidents: totals.incident,
    enforcement: totals.enforcement,
    proposedPenalty: totals.proposed,
    assessedPenalty: totals.assessed,
    assessedCases: totals.assessedCases,
    propertyDamage: totals.propertyDamage,
    propertyDamageIncidents: totals.propertyDamageIncidents,
    nrcTotal: nrc.total,
    years,
    incidentRecords: incidents,
    enforcementRecords: enforcement,
    nrcRecords: nrc.records,
    page: Math.min(Math.max(1, page), pageCount),
    nrcPage: nrc.page,
  };
}

async function familiesFromDatabase(): Promise<CompanyFamily[] | null> {
  if (!canQueryDatabase()) return null;
  try {
    await ensureSchemaOnce();
    return await remember(["company-families-v1"], () => familiesQuery());
  } catch (error) {
    markDatabaseDown();
    console.error("[phmsawatch] company catalog failed", error instanceof Error ? error.message : error);
    return null;
  }
}

async function familiesQuery(): Promise<CompanyFamily[] | null> {
    const rows = await query<{
      slug: string;
      display_name: string;
      method: string;
      opid_count: number | null;
      opid: string;
      link_strength: number | null;
      anchor_primary_opid: string | null;
      current_name: string | null;
    }>(
      `SELECT c.slug, c.display_name, c.method, c.opid_count, co.opid, co.link_strength, co.anchor_primary_opid, o.current_name
       FROM company c
       JOIN company_operator co ON co.company_id = c.company_id AND NOT co.excluded
       LEFT JOIN operator o ON o.opid = co.opid
       ORDER BY c.display_name, co.opid`,
    );
    if (rows.length === 0) return null;
    const grouped = new Map<string, CompanyFamily>();
    for (const row of rows) {
      const family = grouped.get(row.slug) ?? {
        slug: row.slug,
        display_name: row.display_name,
        method: row.method === "curated" ? "curated" : "derived",
        opid_count: row.opid_count ?? 0,
        anchor_primary_opid: row.anchor_primary_opid ?? "",
        members: [],
      };
      family.members.push({
        opid: row.opid,
        name: row.current_name,
        link_strength: row.link_strength ?? 0,
        anchor_primary_opid: row.anchor_primary_opid ?? family.anchor_primary_opid,
        excluded: false,
      });
      grouped.set(row.slug, family);
    }
    return [...grouped.values()];
}

async function storedAsOf(): Promise<string | null> {
  return remember(["company-as-of-v1"], async () => {
    const rows = await query<{ as_of: string | null }>(`SELECT max(sp_data_as_of)::text AS as_of FROM safety_program_link`);
    return rows[0]?.as_of ?? null;
  });
}

async function filingCounts(opids: string[]): Promise<Map<string, { incident: number; enforcement: number }>> {
  const counts = new Map<string, { incident: number; enforcement: number }>();
  if (opids.length === 0 || !canQueryDatabase()) return counts;
  try {
    await ensureSchemaOnce();
    const rows = await query<{ opid: string; record_type: string; n: number }>(
      `SELECT opid, record_type, count(*)::int AS n
       FROM entries
       WHERE opid = ANY($1::text[])
       GROUP BY opid, record_type`,
      [opids],
    );
    for (const row of rows) {
      const current = counts.get(row.opid) ?? { incident: 0, enforcement: 0 };
      if (row.record_type === "incident") current.incident = row.n;
      if (row.record_type === "enforcement") current.enforcement = row.n;
      counts.set(row.opid, current);
    }
  } catch (error) {
    markDatabaseDown();
    console.error("[phmsawatch] company filing counts failed", error instanceof Error ? error.message : error);
  }
  return counts;
}

async function filingTotals(opids: string[]): Promise<{
  incident: number;
  enforcement: number;
  proposed: number;
  assessed: number;
  assessedCases: number;
  propertyDamage: number;
  propertyDamageIncidents: number;
}> {
  const empty = { incident: 0, enforcement: 0, proposed: 0, assessed: 0, assessedCases: 0, propertyDamage: 0, propertyDamageIncidents: 0 };
  if (!canQueryDatabase()) return empty;
  await ensureSchemaOnce();
  const rows = await query<{
    record_type: string;
    n: number;
    proposed: number;
    assessed: number;
    assessed_cases: number;
    property_damage: number;
    damage_incidents: number;
  }>(
    `SELECT record_type,
            count(*)::int AS n,
            COALESCE(SUM(proposed_penalty) FILTER (WHERE record_type = 'enforcement'), 0)::float8 AS proposed,
            COALESCE(SUM(assessed_penalty) FILTER (WHERE assessed_penalty IS NOT NULL), 0)::float8 AS assessed,
            count(*) FILTER (WHERE assessed_penalty IS NOT NULL)::int AS assessed_cases,
            COALESCE(SUM(property_damage) FILTER (WHERE record_type = 'incident' AND property_damage IS NOT NULL), 0)::float8 AS property_damage,
            count(*) FILTER (WHERE record_type = 'incident' AND property_damage IS NOT NULL)::int AS damage_incidents
     FROM entries
     WHERE opid = ANY($1::text[])
     GROUP BY record_type`,
    [opids],
  );
  let incident = 0;
  let enforcement = 0;
  let proposed = 0;
  let assessed = 0;
  let assessedCases = 0;
  let propertyDamage = 0;
  let propertyDamageIncidents = 0;
  for (const row of rows) {
    if (row.record_type === "incident") {
      incident = row.n;
      propertyDamage = Number(row.property_damage);
      propertyDamageIncidents = row.damage_incidents;
    }
    if (row.record_type === "enforcement") {
      enforcement = row.n;
      proposed = Number(row.proposed);
      assessed = Number(row.assessed);
      assessedCases = row.assessed_cases;
    }
  }
  return { incident, enforcement, proposed, assessed, assessedCases, propertyDamage, propertyDamageIncidents };
}

async function yearCounts(opids: string[], family: CompanyFamily): Promise<CompanyYearCount[]> {
  const years = new Map<number, CompanyYearCount>();
  const bump = (year: number, field: "incidents" | "enforcement" | "nrc", count: number) => {
    const row = years.get(year) ?? { year, incidents: 0, enforcement: 0, nrc: 0 };
    row[field] += count;
    years.set(year, row);
  };
  if (canQueryDatabase()) {
    await ensureSchemaOnce();
    const rows = await query<{ year: number; record_type: string; n: number }>(
      `SELECT (EXTRACT(YEAR FROM event_date))::int AS year, record_type, count(*)::int AS n
       FROM entries
       WHERE opid = ANY($1::text[]) AND event_date IS NOT NULL
       GROUP BY 1, 2`,
      [opids],
    );
    for (const row of rows) {
      if (row.record_type === "incident") bump(row.year, "incidents", row.n);
      if (row.record_type === "enforcement") bump(row.year, "enforcement", row.n);
    }
  }
  const keys = await nameKeys(family);
  if (keys.length > 0 && (await nrcStored())) {
    const rows = await query<{ year: number; n: number }>(
      `SELECT (EXTRACT(YEAR FROM received_on))::int AS year, count(*)::int AS n
       FROM nrc_reports
       WHERE company_key = ANY($1::text[]) AND received_on IS NOT NULL
       GROUP BY 1`,
      [keys],
    );
    for (const row of rows) bump(row.year, "nrc", row.n);
  }
  return [...years.values()].sort((a, b) => b.year - a.year);
}

async function recordPage(opids: string[], recordType: "incident" | "enforcement", page: number): Promise<PhmsaRecord[]> {
  if (!canQueryDatabase()) return [];
  await ensureSchemaOnce();
  const offset = Math.max(0, page - 1) * PAGE_SIZE;
  const rows = await query<EntryRow>(
    `SELECT ${ENTRY_SELECT_LIST}
     FROM entries
     WHERE opid = ANY($1::text[]) AND record_type = $2
     ORDER BY event_date DESC NULLS LAST, case_or_report_id ASC
     LIMIT ${PAGE_SIZE} OFFSET $3`,
    [opids, recordType, offset],
  );
  return rows.map(rowToRecord).filter((record): record is PhmsaRecord => record != null);
}

async function nrcPageFor(family: CompanyFamily, page: number): Promise<{ records: NrcReport[]; total: number; page: number }> {
  const keys = await nameKeys(family);
  if (keys.length === 0) return { records: [], total: 0, page: 1 };
  const stored = await nrcStored();
  if (stored) {
    const counts = await query<{ n: number }>(`SELECT count(*)::int AS n FROM nrc_reports WHERE company_key = ANY($1::text[])`, [keys]);
    const total = counts[0]?.n ?? 0;
    const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const safe = Math.min(Math.max(1, page), pageCount);
    const rows = await query<Record<string, unknown>>(
      `SELECT ${NRC_LIST_COLUMNS} FROM nrc_reports
       WHERE company_key = ANY($1::text[])
       ORDER BY received_on DESC NULLS LAST, seqnos ASC
       LIMIT ${PAGE_SIZE} OFFSET $2`,
      [keys, (safe - 1) * PAGE_SIZE],
    );
    return {
      records: rows.map((row) => rowToNrc(row, false)).filter((record): record is NrcReport => record != null),
      total,
      page: safe,
    };
  }
  const matched = loadNrcSeed().records.filter((record) => record.company_key != null && keys.includes(record.company_key));
  const pageCount = Math.max(1, Math.ceil(matched.length / PAGE_SIZE));
  const safe = Math.min(Math.max(1, page), pageCount);
  const start = (safe - 1) * PAGE_SIZE;
  return { records: matched.slice(start, start + PAGE_SIZE), total: matched.length, page: safe };
}

async function nameKeys(family: CompanyFamily): Promise<string[]> {
  const names = new Set(family.members.map((member) => member.name).filter((name): name is string => Boolean(name)));
  if (canQueryDatabase()) {
    try {
      await ensureSchemaOnce();
      const rows = await query<{ operator_name: string }>(
        `SELECT DISTINCT operator_name FROM entries WHERE opid = ANY($1::text[])`,
        [family.members.map((member) => member.opid)],
      );
      for (const row of rows) names.add(row.operator_name);
    } catch (error) {
      markDatabaseDown();
      console.error("[phmsawatch] company name keys failed", error instanceof Error ? error.message : error);
    }
  }
  const keys = new Set<string>();
  for (const name of names) {
    const key = companyKey(name);
    if (key) keys.add(key);
  }
  return [...keys];
}
