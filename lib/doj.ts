import { readFileSync } from "node:fs";
import path from "node:path";
import { cache } from "react";
import { canQueryDatabase, ensureSchema, ensureSchemaOnce, getPool, markDatabaseDown, query } from "@/lib/db";
import { remember } from "@/lib/public-cache";

export interface DojOperator {
  name: string;
  opid: string | null;
}

export interface DojCase {
  id: string;
  case_numbers: string[];
  cpfs: string[];
  civil_penalty: number | null;
  closed_date: string | null;
  region: string | null;
  operators: DojOperator[];
  source_url: string | null;
}

interface DojSeed {
  data_as_of: string | null;
  source_url: string;
  cases: DojCase[];
}

const seed = cache((): DojSeed => {
  return JSON.parse(readFileSync(path.join(process.cwd(), "data", "doj-cases.json"), "utf8")) as DojSeed;
});

export function parseDojCase(entry: unknown): DojCase | null {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const raw = entry as Record<string, unknown>;
  const id = text(raw.id);
  const cpfs = stringList(raw.cpfs);
  if (!id || cpfs.length === 0) return null;
  return {
    id,
    case_numbers: stringList(raw.case_numbers),
    cpfs,
    civil_penalty: numberValue(raw.civil_penalty),
    closed_date: dateOnly(text(raw.closed_date)),
    region: text(raw.region),
    operators: operators(raw.operators),
    source_url: text(raw.source_url),
  };
}

/** Parse PHMSA's doj-cases page-data.json into upsert rows, including El Paso. */
export function dojCasesFromPageData(payload: unknown): DojCase[] {
  const rows = findDojCases(payload);
  return rows.map(fromPhmsaRow).filter((item): item is DojCase => item != null);
}

const catalog = cache(async (): Promise<DojCase[]> => {
  const stored = await casesFromDatabase();
  return stored ?? seed().cases;
});

export async function listDojCases(): Promise<{ cases: DojCase[]; dataAsOf: string | null }> {
  const cases = await catalog();
  return { cases, dataAsOf: seed().data_as_of };
}

export async function dojForCpf(cpf: string): Promise<DojCase | null> {
  const cases = await catalog();
  return cases.find((item) => item.cpfs.includes(cpf)) ?? null;
}

export async function replaceDojCases(cases: DojCase[], dataAsOf: string | null): Promise<{ upserted: number }> {
  await ensureSchema();
  const pool = getPool();
  if (!pool) throw new Error("DATABASE_URL is not configured");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM doj_case_cpf");
    await client.query("DELETE FROM doj_case");
    for (const item of cases) {
      await client.query(
        `INSERT INTO doj_case (id, case_numbers, civil_penalty, closed_date, region, operators, source_url, data_as_of)
         VALUES ($1, $2::text[], $3, $4::date, $5, $6::jsonb, $7, $8)`,
        [item.id, item.case_numbers, item.civil_penalty, item.closed_date, item.region, JSON.stringify(item.operators), item.source_url, dataAsOf],
      );
      for (const cpf of item.cpfs) {
        await client.query(`INSERT INTO doj_case_cpf (doj_id, cpf) VALUES ($1, $2)`, [item.id, cpf]);
      }
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return { upserted: cases.length };
}

async function casesFromDatabase(): Promise<DojCase[] | null> {
  if (!canQueryDatabase()) return null;
  try {
    await ensureSchemaOnce();
    return await remember(["doj-cases-v1"], loadDojCases);
  } catch (error) {
    markDatabaseDown();
    console.error("[phmsawatch] doj catalog failed", error instanceof Error ? error.message : error);
    return null;
  }
}

async function loadDojCases(): Promise<DojCase[] | null> {
    const count = await query<{ n: number }>(`SELECT count(*)::int AS n FROM doj_case`);
    if ((count[0]?.n ?? 0) === 0) return null;
    const rows = await query<{
      id: string;
      case_numbers: string[] | null;
      civil_penalty: number | null;
      closed_date: string | null;
      region: string | null;
      operators: unknown;
      source_url: string | null;
      cpfs: string[] | null;
    }>(
      `SELECT c.id, c.case_numbers, c.civil_penalty, c.closed_date::text, c.region, c.operators, c.source_url,
              COALESCE(ARRAY_AGG(l.cpf ORDER BY l.cpf) FILTER (WHERE l.cpf IS NOT NULL), '{}') AS cpfs
       FROM doj_case c
       LEFT JOIN doj_case_cpf l ON l.doj_id = c.id
       GROUP BY c.id
       ORDER BY c.closed_date DESC NULLS LAST, c.id`,
    );
    return rows.map((row) => ({
      id: row.id,
      case_numbers: row.case_numbers ?? [],
      cpfs: row.cpfs ?? [],
      civil_penalty: row.civil_penalty,
      closed_date: row.closed_date,
      region: row.region,
      operators: operators(row.operators),
      source_url: row.source_url,
    }));
}

function fromPhmsaRow(row: Record<string, unknown>): DojCase | null {
  const caseLink = text(row.caseLink);
  if (!caseLink) return null;
  const cpfs = caseLink.split("_").map((item) => item.trim()).filter(Boolean);
  const numbers = (text(row.dojNum) ?? "")
    .split(/\n+/)
    .map((item) => item.trim())
    .filter(Boolean);
  return {
    id: caseLink,
    case_numbers: numbers,
    cpfs,
    civil_penalty: money(text(row.civilPenalty)),
    closed_date: usDate(text(row.closedDt)),
    region: text(row.region),
    operators: operators(row.operators),
    source_url: `https://primis.phmsa.dot.gov/enforcement-data/case/${caseLink}`,
  };
}

function findDojCases(payload: unknown): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = [];
  const walk = (value: unknown) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.doj_cases)) {
      for (const item of record.doj_cases) {
        if (item && typeof item === "object") found.push(item as Record<string, unknown>);
      }
    }
    for (const child of Object.values(record)) walk(child);
  };
  walk(payload);
  return found;
}

function operators(value: unknown): DojOperator[] {
  if (!Array.isArray(value)) return [];
  const out: DojOperator[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    const name = text(raw.name) ?? text(raw.operatorName);
    if (!name) continue;
    const opid = text(raw.opid) ?? (raw.operatorId == null ? null : String(raw.operatorId));
    out.push({ name, opid });
  }
  return out;
}

function text(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map(text).filter((item): item is string => Boolean(item));
}

function numberValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return money(text(value));
}

function money(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number(value.replace(/[$,]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function dateOnly(value: string | null): string | null {
  if (!value) return null;
  const iso = value.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1] ?? null;
  return usDate(value);
}

function usDate(value: string | null): string | null {
  if (!value) return null;
  const match = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return null;
  return `${match[3]}-${match[1].padStart(2, "0")}-${match[2].padStart(2, "0")}`;
}

