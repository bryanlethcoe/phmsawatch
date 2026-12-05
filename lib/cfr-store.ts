import { planCfrRewrite } from "@/lib/cfr";
import { getPool } from "@/lib/db";
import { refreshPublicData } from "@/lib/public-cache";

export interface CfrRewriteReport {
  dry_run: boolean;
  distinct_sections_before: number;
  distinct_sections_after: number;
  citation_rows_before: number;
  citation_rows_after: number;
  entries_changed: number;
  duplicates_merged: number;
  blanks_dropped: number;
  entries_before: number;
  entries_after: number;
}

function sectionArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (Array.isArray(parsed)) return parsed;
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Rewrite `entries.cfr_sections` with the shared citation normalizer.
 * Rows that become the same section on one case collapse to one value.
 * The case row itself is never deleted. A second run changes nothing.
 */
export async function rewriteStoredCfrSections(dryRun: boolean): Promise<CfrRewriteReport> {
  const pool = getPool();
  if (!pool) throw new Error("DATABASE_URL is not configured");
  const client = await pool.connect();
  let report: CfrRewriteReport;
  try {
    await client.query("BEGIN");
    const totals = await client.query<{ n: number }>("SELECT count(*)::int AS n FROM entries");
    const entriesBefore = totals.rows[0]?.n ?? 0;
    const result = await client.query<{ case_or_report_id: string; cfr_sections: unknown }>(
      "SELECT case_or_report_id, cfr_sections FROM entries",
    );

    const before = new Set<string>();
    const after = new Set<string>();
    let citationRowsBefore = 0;
    let citationRowsAfter = 0;
    let entriesChanged = 0;
    let duplicatesMerged = 0;
    let blanksDropped = 0;
    const updates: { id: string; sections: string[] }[] = [];

    for (const row of result.rows) {
      const current = sectionArray(row.cfr_sections);
      citationRowsBefore += current.length;
      for (const item of current) {
        if (typeof item === "string" && item.trim()) before.add(item);
      }
      const plan = planCfrRewrite(current);
      citationRowsAfter += plan.next.length;
      for (const item of plan.next) after.add(item);
      duplicatesMerged += plan.duplicatesMerged;
      blanksDropped += plan.blanksDropped;
      if (plan.changed) {
        entriesChanged += 1;
        updates.push({ id: row.case_or_report_id, sections: plan.next });
      }
    }

    if (citationRowsBefore !== citationRowsAfter + duplicatesMerged + blanksDropped) {
      throw new Error("citation rewrite counts do not balance");
    }

    if (!dryRun && updates.length > 0) {
      for (let index = 0; index < updates.length; index += 500) {
        const chunk = updates.slice(index, index + 500);
        const updated = await client.query(
          `UPDATE entries AS e
           SET cfr_sections = v.sections::jsonb
           FROM unnest($1::text[], $2::text[]) AS v(id, sections)
           WHERE e.case_or_report_id = v.id`,
          [chunk.map((row) => row.id), chunk.map((row) => JSON.stringify(row.sections))],
        );
        if (updated.rowCount !== chunk.length) {
          throw new Error(`citation rewrite updated ${updated.rowCount ?? 0} of ${chunk.length} cases`);
        }
      }
    }

    const afterTotals = await client.query<{ n: number }>("SELECT count(*)::int AS n FROM entries");
    const entriesAfter = afterTotals.rows[0]?.n ?? 0;
    if (entriesAfter !== entriesBefore) {
      throw new Error("citation rewrite changed the number of cases");
    }

    await client.query(dryRun ? "ROLLBACK" : "COMMIT");
    report = {
      dry_run: dryRun,
      distinct_sections_before: before.size,
      distinct_sections_after: after.size,
      citation_rows_before: citationRowsBefore,
      citation_rows_after: citationRowsAfter,
      entries_changed: entriesChanged,
      duplicates_merged: duplicatesMerged,
      blanks_dropped: blanksDropped,
      entries_before: entriesBefore,
      entries_after: entriesAfter,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  if (!dryRun) refreshPublicData();
  return report;
}
