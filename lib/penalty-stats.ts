import { canQueryDatabase, ensureSchemaOnce, query } from "@/lib/db";
import { reductionPercent } from "@/lib/penalty";

export interface AssessedRollup {
  cases: number;
  proposed: number;
  assessed: number;
  percent: number | null;
}

/** Proposed vs assessed for enforcement cases that have both amounts. */
export async function assessedRollup(opids: string[]): Promise<AssessedRollup | null> {
  if (opids.length === 0 || !canQueryDatabase()) return null;
  await ensureSchemaOnce();
  const rows = await query<{ proposed: number; assessed: number; n: number }>(
    `SELECT COALESCE(SUM(proposed_penalty), 0)::float8 AS proposed,
            COALESCE(SUM(assessed_penalty), 0)::float8 AS assessed,
            count(*)::int AS n
     FROM entries
     WHERE record_type = 'enforcement'
       AND opid = ANY($1::text[])
       AND proposed_penalty > 0
       AND assessed_penalty IS NOT NULL`,
    [opids],
  );
  const row = rows[0];
  if (!row || row.n === 0 || Number(row.proposed) <= 0) return null;
  const proposed = Number(row.proposed);
  const assessed = Number(row.assessed);
  return { cases: row.n, proposed, assessed, percent: reductionPercent(assessed, proposed) };
}
