import { unstable_cache } from "next/cache";
import { listFamilies } from "@/lib/company-read";
import { canQueryDatabase, ensureSchemaOnce, markDatabaseDown, query } from "@/lib/db";
import { buildOperatorIndex, type OperatorIndex, type OperatorNameStat, type OperatorStateStat } from "@/lib/operator-index";
import { PUBLIC_DATA_TAG, PUBLIC_REVALIDATE_SECONDS, TRENDS_TAG } from "@/lib/public-cache";
import { loadSeed } from "@/lib/seed";

const emptyIndex = (): OperatorIndex => ({ operators: [], families: [] });

/**
 * One cached directory of every OpID that has a filing, plus company families.
 * The Trends type-ahead searches this in the browser. Typing does not query Neon.
 */
export const getOperatorIndex = unstable_cache(loadOperatorIndex, ["operator-index-v1"], {
  revalidate: PUBLIC_REVALIDATE_SECONDS,
  tags: [TRENDS_TAG, PUBLIC_DATA_TAG],
});

async function loadOperatorIndex(): Promise<OperatorIndex> {
  if (canQueryDatabase()) {
    try {
      await ensureSchemaOnce();
      const [names, states, families] = await Promise.all([
        query<OperatorNameStat>(
          `SELECT opid,
                  operator_name AS name,
                  count(*)::int AS filings,
                  max(event_date)::text AS latest
           FROM entries
           WHERE btrim(operator_name) <> ''
           GROUP BY opid, operator_name`,
        ),
        query<OperatorStateStat>(
          `SELECT opid, state, count(*)::int AS filings
           FROM entries
           WHERE state IS NOT NULL AND btrim(state) <> ''
           GROUP BY opid, state`,
        ),
        listFamilies(),
      ]);
      return buildOperatorIndex(names, states, families);
    } catch (error) {
      markDatabaseDown();
      console.error("[phmsawatch] operator index failed", error instanceof Error ? error.message : error);
    }
  }
  return indexFromSeed();
}

async function indexFromSeed(): Promise<OperatorIndex> {
  const families = await listFamilies().catch(() => []);
  const names = new Map<string, OperatorNameStat>();
  const states = new Map<string, OperatorStateStat>();
  for (const record of loadSeed().records) {
    const name = (record.operator_name ?? "").replace(/\s+/g, " ").trim();
    if (name) {
      const key = `${record.opid}\u0000${name}`;
      const current = names.get(key) ?? { opid: record.opid, name, filings: 0, latest: null };
      current.filings += 1;
      if (record.date && (!current.latest || record.date > current.latest)) current.latest = record.date;
      names.set(key, current);
    }
    const state = (record.state ?? "").trim();
    if (state) {
      const key = `${record.opid}\u0000${state}`;
      const current = states.get(key) ?? { opid: record.opid, state, filings: 0 };
      current.filings += 1;
      states.set(key, current);
    }
  }
  if (names.size === 0 && families.length === 0) return emptyIndex();
  return buildOperatorIndex([...names.values()], [...states.values()], families);
}
