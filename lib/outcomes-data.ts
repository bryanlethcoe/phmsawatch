import { canQueryDatabase, ensureSchemaOnce, logError, markDatabaseDown, query } from "@/lib/db";
import { isUndefinedColumn } from "@/lib/pageview";
import { remember } from "@/lib/public-cache";
import { loadSeed } from "@/lib/seed";
import { listDojCases } from "@/lib/doj";
import { buildOutcomesSnapshot, outcomeCaseFromRecord, type OutcomeCase, type OutcomesSnapshot } from "@/lib/outcomes";

const OUTCOME_SELECT = `
  case_or_report_id,
  operator_name,
  opid,
  region,
  case_type,
  status,
  event_date::text AS date,
  closed_date::text AS closed_date,
  proposed_penalty,
  assessed_penalty,
  collected_penalty,
  latest_order_type,
  latest_order_date::text AS latest_order_date,
  resolution_type,
  resolution_date::text AS resolution_date,
  penalty_withdrawn_date::text AS penalty_withdrawn_date,
  penalty_reduction_basis,
  data_as_of
`;

const OUTCOME_SELECT_BASE = `
  case_or_report_id,
  operator_name,
  opid,
  region,
  case_type,
  status,
  event_date::text AS date,
  closed_date::text AS closed_date,
  proposed_penalty,
  assessed_penalty,
  collected_penalty,
  latest_order_type,
  latest_order_date::text AS latest_order_date,
  data_as_of
`;

export interface OutcomeCaseLoad {
  records: OutcomeCase[];
  source: "postgres" | "seed";
}

export async function loadOutcomeCases(): Promise<OutcomeCaseLoad> {
  if (!canQueryDatabase()) return seedOutcomeCases();
  try {
    const live = await remember(["enforcement-outcomes-cases-v2"], loadPostgresOutcomeCases);
    if (live) return live;
  } catch (error) {
    markDatabaseDown();
    await logError("loadOutcomeCases", error);
  }
  return seedOutcomeCases();
}

export async function loadOutcomes(): Promise<OutcomesSnapshot> {
  const loaded = await loadOutcomeCases();
  const doj = await listDojCases();
  return buildOutcomesSnapshot(loaded.records, loaded.source, doj.cases);
}

async function loadPostgresOutcomeCases(): Promise<OutcomeCaseLoad | null> {
  await ensureSchemaOnce();
  const counts = await query<{ n: number }>(`SELECT count(*)::int AS n FROM entries WHERE record_type = 'enforcement'`);
  if ((counts[0]?.n ?? 0) === 0) return null;
  const rows = await queryOutcomeRows();
  return { records: rows, source: "postgres" };
}

async function queryOutcomeRows(): Promise<OutcomeCase[]> {
  try {
    const rows = await query<OutcomeCase>(
      `SELECT ${OUTCOME_SELECT}
       FROM entries
       WHERE record_type = 'enforcement'`,
    );
    return rows.map(normalizeOutcomeRow);
  } catch (error) {
    if (!isUndefinedColumn(error)) throw error;
    const rows = await query<OutcomeCase>(
      `SELECT ${OUTCOME_SELECT_BASE}
       FROM entries
       WHERE record_type = 'enforcement'`,
    );
    return rows.map((row) =>
      normalizeOutcomeRow({
        ...row,
        resolution_type: undefined,
        resolution_date: undefined,
        penalty_withdrawn_date: undefined,
        penalty_reduction_basis: undefined,
      }),
    );
  }
}

function normalizeOutcomeRow(row: OutcomeCase): OutcomeCase {
  return {
    ...row,
    proposed_penalty: asAmount(row.proposed_penalty),
    assessed_penalty: asAmount(row.assessed_penalty),
    collected_penalty: asAmount(row.collected_penalty),
    penalty_reduction_basis: row.penalty_reduction_basis ?? (row.penalty_reduction_basis === undefined ? undefined : null),
  };
}

function asAmount(value: number | string | null | undefined): number | null {
  if (value == null || value === "") return null;
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) ? amount : null;
}

function seedOutcomeCases(): OutcomeCaseLoad {
  const records = loadSeed()
    .records.map(outcomeCaseFromRecord)
    .filter((record): record is OutcomeCase => record != null);
  return { records, source: "seed" };
}
