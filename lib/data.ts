import {
  canQueryDatabase,
  databaseConfigured,
  logError,
  markDatabaseDown,
  query,
  rowToRecord,
  type EntryRow,
} from "@/lib/db";
import { loadSeed } from "@/lib/seed";
import type { AdminStats, LiveStats, PhmsaRecord, SeedMeta, SponsorWeek } from "@/lib/types";

export interface Dataset {
  records: PhmsaRecord[];
  source: "postgres" | "seed";
  meta: SeedMeta;
}

export async function getDataset(): Promise<Dataset> {
  const seed = loadSeed();
  if (!canQueryDatabase()) {
    return { records: seed.records, source: "seed", meta: seed.meta };
  }
  try {
    const rows = await query<EntryRow>(
      `SELECT * FROM entries ORDER BY event_date DESC NULLS LAST, case_or_report_id ASC`,
    );
    const records = rows.map(rowToRecord).filter((record): record is PhmsaRecord => record != null);
    if (records.length === 0) {
      return { records: seed.records, source: "seed", meta: seed.meta };
    }
    return { records, source: "postgres", meta: seed.meta };
  } catch (error) {
    markDatabaseDown();
    await logError("getDataset", error);
    return { records: seed.records, source: "seed", meta: seed.meta };
  }
}

export async function getActiveSponsor(): Promise<SponsorWeek | null> {
  if (!canQueryDatabase()) return null;
  try {
    const rows = await query<SponsorWeek>(
      `SELECT id::text, sponsor_slug, sponsor_name, tagline, target_url,
              week_start::text, week_end::text, active
       FROM sponsor_weeks
       WHERE active = true
         AND week_start <= CURRENT_DATE
         AND (week_end IS NULL OR week_end >= CURRENT_DATE)
       ORDER BY week_start DESC
       LIMIT 1`,
    );
    return rows[0] ?? null;
  } catch (error) {
    markDatabaseDown();
    await logError("getActiveSponsor", error);
    return null;
  }
}

export async function getLiveStats(): Promise<LiveStats | null> {
  if (!databaseConfigured()) return null;
  try {
    const rows = await query<{
      pageviews: number;
      subscribers: number;
      records: number;
      operators: number;
    }>(
      `SELECT
         (SELECT count(*)::int FROM pageviews) AS pageviews,
         (SELECT count(*)::int FROM signups) AS subscribers,
         (SELECT count(*)::int FROM entries) AS records,
         (SELECT count(DISTINCT opid)::int FROM entries) AS operators`,
    );
    return rows[0] ?? null;
  } catch (error) {
    markDatabaseDown();
    await logError("getLiveStats", error);
    return null;
  }
}

export async function getAdminStats(): Promise<AdminStats> {
  const rows = await query<{
    enforcement: number;
    incident: number;
    lng: number;
    total: number;
    operators: number;
    pending_submissions: number;
    signups: number;
    views_7: number;
    views_30: number;
    views_all: number;
    sponsor_weeks: number;
    sponsor_clicks: number;
    recent_errors: number;
  }>(
    `SELECT
       (SELECT count(*)::int FROM entries WHERE record_type = 'enforcement') AS enforcement,
       (SELECT count(*)::int FROM entries WHERE record_type = 'incident') AS incident,
       (SELECT count(*)::int FROM entries WHERE system_type = 'LNG') AS lng,
       (SELECT count(*)::int FROM entries) AS total,
       (SELECT count(DISTINCT opid)::int FROM entries) AS operators,
       (SELECT count(*)::int FROM submissions WHERE status = 'pending') AS pending_submissions,
       (SELECT count(*)::int FROM signups) AS signups,
       (SELECT count(*)::int FROM pageviews WHERE created_at >= now() - interval '7 days') AS views_7,
       (SELECT count(*)::int FROM pageviews WHERE created_at >= now() - interval '30 days') AS views_30,
       (SELECT count(*)::int FROM pageviews) AS views_all,
       (SELECT count(*)::int FROM sponsor_weeks) AS sponsor_weeks,
       (SELECT count(*)::int FROM sponsor_clicks) AS sponsor_clicks,
       (SELECT count(*)::int FROM errors WHERE created_at >= now() - interval '7 days') AS recent_errors`,
  );
  const row = rows[0];
  return {
    entries: {
      enforcement: row?.enforcement ?? 0,
      incident: row?.incident ?? 0,
      lng: row?.lng ?? 0,
      total: row?.total ?? 0,
      operators: row?.operators ?? 0,
    },
    pending_submissions: row?.pending_submissions ?? 0,
    signups: row?.signups ?? 0,
    pageviews: {
      days_7: row?.views_7 ?? 0,
      days_30: row?.views_30 ?? 0,
      all_time: row?.views_all ?? 0,
    },
    sponsor_weeks: row?.sponsor_weeks ?? 0,
    sponsor_clicks: row?.sponsor_clicks ?? 0,
    recent_errors: row?.recent_errors ?? 0,
    generated_at: new Date().toISOString(),
  };
}
