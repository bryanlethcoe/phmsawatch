import { readFileSync } from "node:fs";
import path from "node:path";
import { deriveCompanyFamilies, normalizeOpid, SAFETY_PROGRAMS, type CompanyOverrides, type SafetyProgramRow } from "@/lib/company-families";
import { companyKey } from "@/lib/company-name";
import { ensureSchema, getPool, query } from "@/lib/db";

const LINK_BATCH = 400;

export async function storeSafetyProgramRows(
  rows: SafetyProgramRow[],
  options: { snapshotId: string; replace: boolean; rebuild: boolean },
): Promise<{ stored: number; families: number | null; opids: number | null }> {
  await ensureSchema();
  const pool = getPool();
  if (!pool) throw new Error("DATABASE_URL is not configured");
  const client = await pool.connect();
  let stored = 0;
  try {
    await client.query("BEGIN");
    if (options.replace) await client.query("DELETE FROM safety_program_link");
    for (const row of rows) {
      const opid = normalizeOpid(row.submitting_opid);
      const name = row.submitting_name?.trim();
      if (!opid || !name) continue;
      await client.query(
        `INSERT INTO operator (opid, current_name, company_key, status)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (opid) DO UPDATE SET
           current_name = EXCLUDED.current_name,
           company_key = EXCLUDED.company_key,
           status = COALESCE(EXCLUDED.status, operator.status)`,
        [opid, name, companyKey(name), row.submitting_status],
      );
    }
    const flat = rows.flatMap(unpivot);
    for (let index = 0; index < flat.length; index += LINK_BATCH) {
      const slice = flat.slice(index, index + LINK_BATCH);
      await client.query(
        `INSERT INTO safety_program_link (
           submitting_opid, system_type, program, primary_opid, primary_label, status,
           enter_date, exit_date, record_source, sp_data_as_of, snapshot_id
         )
         SELECT * FROM unnest(
           $1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[],
           $7::date[], $8::date[], $9::text[], $10::timestamptz[], $11::text[]
         )`,
        [
          slice.map((link) => link.submitting_opid),
          slice.map((link) => link.system_type),
          slice.map((link) => link.program),
          slice.map((link) => link.primary_opid),
          slice.map((link) => link.primary_label),
          slice.map((link) => link.status),
          slice.map((link) => link.enter_date),
          slice.map((link) => link.exit_date),
          slice.map((link) => link.record_source),
          slice.map((link) => link.sp_data_as_of),
          slice.map(() => options.snapshotId),
        ],
      );
      stored += slice.length;
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  if (!options.rebuild) return { stored, families: null, opids: null };
  const rebuilt = await rebuildFamilies(options.snapshotId);
  return { stored, families: rebuilt.families, opids: rebuilt.opids };
}

async function rebuildFamilies(snapshotId: string): Promise<{ families: number; opids: number }> {
  const links = await query<{
    submitting_opid: string;
    submitting_name: string | null;
    system_type: string;
    program: string;
    primary_opid: string;
    primary_label: string | null;
    status: string;
    enter_date: string | null;
    exit_date: string | null;
    record_source: string | null;
    sp_data_as_of: string;
  }>(
    `SELECT l.submitting_opid, NULL::text AS submitting_name, l.system_type, l.program, l.primary_opid,
            l.primary_label, l.status, l.enter_date::text, l.exit_date::text, l.record_source, l.sp_data_as_of::text
     FROM safety_program_link l
     WHERE l.snapshot_id = $1`,
    [snapshotId],
  );
  const grouped = new Map<string, SafetyProgramRow>();
  for (const link of links) {
    const key = `${link.submitting_opid}\t${link.system_type}`;
    const row: SafetyProgramRow = grouped.get(key) ?? {
      submitting_opid: link.submitting_opid,
      submitting_name: null,
      submitting_status: null,
      system_type: link.system_type,
      record_source: link.record_source,
      record_created: null,
      data_as_of: link.sp_data_as_of,
      programs: {},
    };
    if ((SAFETY_PROGRAMS as readonly string[]).includes(link.program)) {
      row.programs[link.program as (typeof SAFETY_PROGRAMS)[number]] = {
        primary_opid: link.primary_opid,
        primary_name: link.primary_label,
        status: link.status,
        enter_date: link.enter_date,
        exit_date: link.exit_date,
      };
    }
    grouped.set(key, row);
  }
  const families = deriveCompanyFamilies([...grouped.values()], loadOverrides());
  const pool = getPool();
  if (!pool) throw new Error("DATABASE_URL is not configured");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO operator (opid, current_name, company_key, first_seen)
       SELECT opid,
              MODE() WITHIN GROUP (ORDER BY operator_name),
              NULL,
              MIN(event_date)
       FROM entries
       GROUP BY opid
       ON CONFLICT (opid) DO UPDATE SET
         current_name = EXCLUDED.current_name,
         first_seen = EXCLUDED.first_seen`,
    );
    const programNames = new Map<string, { name: string; status: string | null; systems: Set<string> }>();
    for (const row of grouped.values()) {
      const opid = normalizeOpid(row.submitting_opid);
      const name = row.submitting_name?.trim();
      if (!opid || !name) continue;
      const current = programNames.get(opid) ?? { name, status: row.submitting_status, systems: new Set<string>() };
      if (row.system_type) current.systems.add(row.system_type);
      programNames.set(opid, current);
    }
    for (const family of families) {
      for (const member of family.members) {
        if (!programNames.has(member.opid) && member.name) {
          programNames.set(member.opid, { name: member.name, status: null, systems: new Set() });
        }
      }
    }
    for (const [opid, info] of programNames) {
      await client.query(
        `INSERT INTO operator (opid, current_name, company_key, status, system_types)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (opid) DO UPDATE SET
           current_name = EXCLUDED.current_name,
           company_key = EXCLUDED.company_key,
           status = EXCLUDED.status,
           system_types = EXCLUDED.system_types`,
        [opid, info.name, companyKey(info.name), info.status, [...info.systems]],
      );
    }
    await client.query("DELETE FROM company_operator");
    await client.query("DELETE FROM company_alias");
    await client.query("DELETE FROM company");
    for (const family of families) {
      const inserted = await client.query<{ company_id: string }>(
        `INSERT INTO company (slug, display_name, method, opid_count) VALUES ($1, $2, $3, $4) RETURNING company_id`,
        [family.slug, family.display_name, family.method, family.opid_count],
      );
      const companyId = inserted.rows[0]?.company_id;
      if (!companyId) continue;
      await client.query(`INSERT INTO company_alias (company_id, alias) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [
        companyId,
        family.display_name,
      ]);
      for (const member of family.members) {
        await client.query(
          `INSERT INTO company_operator (company_id, opid, link_strength, anchor_primary_opid, source, as_of, excluded)
           VALUES ($1, $2, $3, $4, 'phmsa_safety_program', now(), $5)
           ON CONFLICT DO NOTHING`,
          [companyId, member.opid, member.link_strength, member.anchor_primary_opid, member.excluded],
        );
      }
    }
    await client.query(
      `INSERT INTO operator_name_alias (opid, name, source)
       SELECT DISTINCT e.opid, e.operator_name, 'entries'
       FROM entries e
       JOIN operator o ON o.opid = e.opid
       ON CONFLICT DO NOTHING`,
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return { families: families.length, opids: families.reduce((sum, family) => sum + family.opid_count, 0) };
}

function loadOverrides(): CompanyOverrides {
  const file = path.join(process.cwd(), "data", "company-overrides.json");
  return JSON.parse(readFileSync(file, "utf8")) as CompanyOverrides;
}

function unpivot(row: SafetyProgramRow): {
  submitting_opid: string;
  system_type: string;
  program: string;
  primary_opid: string;
  primary_label: string | null;
  status: string;
  enter_date: string | null;
  exit_date: string | null;
  record_source: string | null;
  sp_data_as_of: string;
}[] {
  const submitting = normalizeOpid(row.submitting_opid);
  const asOf = row.data_as_of ?? new Date(0).toISOString();
  const system = row.system_type?.trim() || "UNKNOWN";
  const links = [];
  for (const program of SAFETY_PROGRAMS) {
    const cell = row.programs[program];
    if (!cell?.primary_opid || !cell.status) continue;
    links.push({
      submitting_opid: submitting,
      system_type: system,
      program,
      primary_opid: normalizeOpid(cell.primary_opid),
      primary_label: cell.primary_name,
      status: cell.status,
      enter_date: dateOnly(cell.enter_date),
      exit_date: dateOnly(cell.exit_date),
      record_source: row.record_source,
      sp_data_as_of: asOf,
    });
  }
  return links;
}

function dateOnly(value: string | null): string | null {
  if (!value) return null;
  const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
  return match?.[1] ?? null;
}
