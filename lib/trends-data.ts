import { unstable_cache } from "next/cache";
import { listFamilies } from "@/lib/company-read";
import { canQueryDatabase, ensureSchemaOnce, markDatabaseDown, query } from "@/lib/db";
import { refreshPublicData, TRENDS_TAG } from "@/lib/public-cache";
import { loadSeed } from "@/lib/seed";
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

export { TRENDS_TAG };

/** Drop cached charts and the rest of the public pages after a data write. */
export function refreshTrends(): void {
  refreshPublicData();
}

export const getTrends = unstable_cache(computeTrends, ["trends-snapshot-v5"], {
  revalidate: 60 * 60 * 24,
  tags: [TRENDS_TAG],
});

async function computeTrends(): Promise<TrendsSnapshot> {
  if (canQueryDatabase()) {
    try {
      await ensureSchemaOnce();
      const [penalties, propertyDamage, caseTypes, sections, incidents, opids, causes, asOf, families] = await Promise.all([
        query<PenaltyYearRow>(
          `SELECT (EXTRACT(YEAR FROM event_date))::int AS year,
                  COALESCE(SUM(proposed_penalty), 0)::float8 AS proposed,
                  COALESCE(SUM(assessed_penalty) FILTER (WHERE assessed_penalty IS NOT NULL), 0)::float8 AS assessed
           FROM entries
           WHERE record_type = 'enforcement' AND event_date IS NOT NULL
           GROUP BY 1`,
        ),
        query<DamageYearRow>(
          `SELECT (EXTRACT(YEAR FROM event_date))::int AS year,
                  COALESCE(SUM(property_damage) FILTER (WHERE property_damage IS NOT NULL), 0)::float8 AS amount,
                  count(*) FILTER (WHERE property_damage IS NOT NULL)::int AS incidents
           FROM entries
           WHERE record_type = 'incident' AND event_date IS NOT NULL
           GROUP BY 1`,
        ),
        query<{ year: number; label: string; count: number }>(
          `SELECT (EXTRACT(YEAR FROM event_date))::int AS year,
                  COALESCE(case_type, '') AS label,
                  count(*)::int AS count
           FROM entries
           WHERE record_type = 'enforcement' AND event_date IS NOT NULL
           GROUP BY 1, 2`,
        ),
        query<SectionCountRow>(
          `SELECT cited.section AS section, count(*)::int AS count
           FROM entries e
           CROSS JOIN LATERAL jsonb_array_elements_text(e.cfr_sections) AS cited(section)
           WHERE e.record_type = 'enforcement' AND btrim(cited.section) <> ''
           GROUP BY 1`,
        ),
        query<{ year: number; label: string; count: number }>(
          `SELECT (EXTRACT(YEAR FROM event_date))::int AS year,
                  COALESCE(system_type, '') AS label,
                  count(*)::int AS count
           FROM entries
           WHERE record_type = 'incident' AND event_date IS NOT NULL
           GROUP BY 1, 2`,
        ),
        query<OpidPenaltyRow>(
          `SELECT opid,
                  COALESCE(SUM(proposed_penalty), 0)::float8 AS proposed,
                  COALESCE(SUM(assessed_penalty) FILTER (WHERE assessed_penalty IS NOT NULL), 0)::float8 AS assessed
           FROM entries
           WHERE record_type = 'enforcement'
           GROUP BY opid`,
        ),
        // Incident filings only. amount is reported total cost, not an enforcement penalty.
        query<{ cause: string; count: number; amount: number }>(
          `SELECT COALESCE(cause, '') AS cause,
                  count(*)::int AS count,
                  COALESCE(SUM(property_damage) FILTER (WHERE property_damage IS NOT NULL), 0)::float8 AS amount
           FROM entries
           WHERE record_type = 'incident'
           GROUP BY 1`,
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
      });
    } catch (error) {
      markDatabaseDown();
      console.error("[phmsawatch] trends aggregate failed", error instanceof Error ? error.message : error);
    }
  }
  return trendsFromSeed();
}

async function trendsFromSeed(): Promise<TrendsSnapshot> {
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
  for (const record of records) {
    if (record.data_as_of) dataAsOf = record.data_as_of;
    const year = Number((record.date ?? "").slice(0, 4));
    if (record.record_type === "enforcement") {
      if (Number.isInteger(year)) {
        const current = penalties.get(year) ?? { year, proposed: 0, assessed: 0 };
        current.proposed += record.proposed_penalty ?? 0;
        if (record.assessed_penalty != null) current.assessed += record.assessed_penalty;
        penalties.set(year, current);
        caseTypes.push({ year, label: normalizeCaseType(record.case_type), count: 1 });
      }
      const row = opids.get(record.opid) ?? { opid: record.opid, proposed: 0, assessed: 0 };
      row.proposed += record.proposed_penalty ?? 0;
      if (record.assessed_penalty != null) row.assessed += record.assessed_penalty;
      opids.set(record.opid, row);
      for (const section of record.cfr_sections) sections.set(section, (sections.get(section) ?? 0) + 1);
    } else if (record.record_type === "incident" && Number.isInteger(year)) {
      incidents.push({ year, label: normalizeSystem(record.system_type), count: 1 });
      const cause = record.cause ?? "";
      const causeRow = causes.get(cause) ?? { count: 0, amount: 0 };
      causeRow.count += 1;
      if (record.property_damage != null) causeRow.amount += record.property_damage;
      causes.set(cause, causeRow);
      if (record.property_damage != null) {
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
  });
}
