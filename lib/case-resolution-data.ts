import { canQueryDatabase, ensureSchemaOnce, logError, markDatabaseDown, query } from "@/lib/db";
import { isUndefinedColumn } from "@/lib/pageview";
import { remember } from "@/lib/public-cache";
import { loadSeed } from "@/lib/seed";
import type { ResolutionCase } from "@/lib/case-resolution";

const RESOLUTION_SELECT = `
  case_or_report_id,
  operator_name,
  opid,
  region,
  case_type,
  status,
  event_date::text AS date,
  closed_date::text AS closed_date,
  latest_order_type,
  latest_order_date::text AS latest_order_date,
  resolution_type,
  resolution_date::text AS resolution_date,
  penalty_withdrawn_date::text AS penalty_withdrawn_date,
  system_type,
  state,
  data_as_of
`;

const RESOLUTION_SELECT_BASE = `
  case_or_report_id,
  operator_name,
  opid,
  region,
  case_type,
  status,
  event_date::text AS date,
  closed_date::text AS closed_date,
  latest_order_type,
  latest_order_date::text AS latest_order_date,
  system_type,
  state,
  data_as_of
`;

const RESOLUTION_CASE_TYPES = [
  "Notice of Probable Violation",
  "Corrective Action Order",
  "Safety Order",
  "Notice of Proposed Safety Order",
  "Notice of Amendment",
];

export interface ResolutionCaseLoad {
  records: ResolutionCase[];
  source: "postgres" | "seed";
}

export async function loadResolutionCases(): Promise<ResolutionCaseLoad> {
  if (!canQueryDatabase()) return seedResolutionCases();
  try {
    const live = await remember(["enforcement-case-resolutions-v1"], loadPostgresResolutionCases);
    if (live) return live;
  } catch (error) {
    markDatabaseDown();
    await logError("loadResolutionCases", error);
  }
  return seedResolutionCases();
}

async function loadPostgresResolutionCases(): Promise<ResolutionCaseLoad | null> {
  await ensureSchemaOnce();
  const counts = await query<{ n: number }>(`SELECT count(*)::int AS n FROM entries WHERE record_type = 'enforcement'`);
  if ((counts[0]?.n ?? 0) === 0) return null;
  const rows = await queryResolutionRows();
  return { records: rows, source: "postgres" };
}

async function queryResolutionRows(): Promise<ResolutionCase[]> {
  try {
    return await query<ResolutionCase>(
      `SELECT ${RESOLUTION_SELECT}
       FROM entries
       WHERE record_type = 'enforcement' AND case_type = ANY($1::text[])`,
      [RESOLUTION_CASE_TYPES],
    );
  } catch (error) {
    if (!isUndefinedColumn(error)) throw error;
    const rows = await query<ResolutionCase>(
      `SELECT ${RESOLUTION_SELECT_BASE}
       FROM entries
       WHERE record_type = 'enforcement' AND case_type = ANY($1::text[])`,
      [RESOLUTION_CASE_TYPES],
    );
    return rows.map((row) => ({
      ...row,
      resolution_type: undefined,
      resolution_date: undefined,
      penalty_withdrawn_date: undefined,
    }));
  }
}

function seedResolutionCases(): ResolutionCaseLoad {
  const records = loadSeed()
    .records.filter((record) => record.record_type === "enforcement")
    .map((record) => ({
      case_or_report_id: record.case_or_report_id,
      operator_name: record.operator_name,
      opid: record.opid,
      region: record.region,
      case_type: record.case_type,
      status: record.status,
      date: record.date,
      closed_date: record.closed_date,
      latest_order_type: record.latest_order_type,
      latest_order_date: record.latest_order_date,
      resolution_type: record.resolution_type,
      resolution_date: record.resolution_date,
      penalty_withdrawn_date: record.penalty_withdrawn_date,
      system_type: record.system_type,
      state: record.state,
      data_as_of: record.data_as_of,
    }));
  return { records, source: "seed" };
}
