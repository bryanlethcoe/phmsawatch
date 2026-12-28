import { ensureSchema, getPool, query } from "@/lib/db";
import { sealNrcReport } from "@/lib/nrc-hash";
import { normalizeNrcStructuredRecord } from "@/lib/nrc-text";
import type { NrcMaterial, NrcReport } from "@/lib/types";

const NRC_COLUMNS = [
  "seqnos",
  "received_at",
  "received_on",
  "call_type",
  "responsible_company",
  "responsible_org_type",
  "company_key",
  "incident_type",
  "incident_cause",
  "incident_datetime",
  "incident_dtg",
  "description",
  "city",
  "state",
  "county",
  "latitude",
  "longitude",
  "potential",
  "offshore",
  "fire_involved",
  "any_evacuations",
  "number_evacuated",
  "any_injuries",
  "number_injured",
  "any_fatalities",
  "number_fatalities",
  "federal_agencies",
  "pipeline_type",
  "dot_regulated",
  "fixed_object_types",
  "platform_rig_name",
  "platform_letter",
  "location_area",
  "location_block",
  "ocsg_number",
  "ocsp_number",
  "materials",
  "match_reasons",
  "source_year",
  "source_url",
  "data_as_of",
  "content_hash",
] as const;

const COLUMN_CASTS: Partial<Record<(typeof NRC_COLUMNS)[number], string>> = {
  received_on: "date",
  latitude: "float8",
  longitude: "float8",
  potential: "boolean",
  number_evacuated: "int",
  number_injured: "int",
  number_fatalities: "int",
  fixed_object_types: "jsonb",
  materials: "jsonb",
  match_reasons: "jsonb",
  source_year: "int",
};

function upsertSql(): string {
  const names = NRC_COLUMNS.join(", ");
  const args = NRC_COLUMNS.map((_, index) => `$${index + 1}::text[]`).join(", ");
  const projected = NRC_COLUMNS.map((column) => {
    const cast = COLUMN_CASTS[column];
    return cast ? `t.${column}::${cast}` : `t.${column}`;
  }).join(", ");
  const assignments = NRC_COLUMNS.filter((column) => column !== "seqnos")
    .map((column) => `${column} = EXCLUDED.${column}`)
    .join(", ");
  return `INSERT INTO nrc_reports (${names})
    SELECT ${projected}
    FROM unnest(${args}) AS t(${names})
    ON CONFLICT (seqnos) DO UPDATE SET ${assignments}, updated_at = now()`;
}

const UPSERT_NRC = upsertSql();
const BATCH = 250;

export async function countNrcReports(): Promise<number> {
  const rows = await query<{ n: number }>(`SELECT count(*)::int AS n FROM nrc_reports`);
  return rows[0]?.n ?? 0;
}

export async function upsertNrcReports(
  records: NrcReport[],
  options: { replaceExisting?: boolean; onlyChanged?: boolean } = {},
): Promise<{ upserted: number; unchanged: number; replaced: boolean }> {
  await ensureSchema();
  const pool = getPool();
  if (!pool) throw new Error("DATABASE_URL is not configured");
  const deduped = nrcRowsForWrite(records);
  let pending = deduped;
  let unchanged = 0;
  if (options.onlyChanged && !options.replaceExisting && deduped.length > 0) {
    const existing = await query<{ seqnos: string; content_hash: string | null }>(
      `SELECT seqnos, content_hash FROM nrc_reports WHERE seqnos = ANY($1::text[])`,
      [deduped.map((record) => record.seqnos)],
    );
    const hashes = new Map(existing.map((row) => [row.seqnos, row.content_hash]));
    pending = deduped.filter((record) => hashes.get(record.seqnos) !== record.content_hash);
    unchanged = deduped.length - pending.length;
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (options.replaceExisting) await client.query("DELETE FROM nrc_reports");
    for (let index = 0; index < pending.length; index += BATCH) {
      const slice = pending.slice(index, index + BATCH);
      const arrays = NRC_COLUMNS.map((column) => slice.map((record) => columnText(record, column)));
      await client.query(UPSERT_NRC, arrays);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return { upserted: pending.length, unchanged, replaced: Boolean(options.replaceExisting) };
}

export interface NrcSourceState {
  source_year: number;
  source_url: string;
  last_modified: string | null;
  etag: string | null;
  content_sha256: string | null;
  qualified_count: number | null;
}

export async function getNrcSourceState(year: number): Promise<NrcSourceState | null> {
  const rows = await query<NrcSourceState>(
    `SELECT source_year, source_url, last_modified, etag, content_sha256, qualified_count
     FROM nrc_source_state WHERE source_year = $1`,
    [year],
  );
  return rows[0] ?? null;
}

export async function saveNrcSourceState(state: NrcSourceState): Promise<void> {
  await query(
    `INSERT INTO nrc_source_state (source_year, source_url, last_modified, etag, content_sha256, qualified_count, fetched_at)
     VALUES ($1, $2, $3, $4, $5, $6, now())
     ON CONFLICT (source_year) DO UPDATE SET
       source_url = EXCLUDED.source_url,
       last_modified = EXCLUDED.last_modified,
       etag = EXCLUDED.etag,
       content_sha256 = EXCLUDED.content_sha256,
       qualified_count = EXCLUDED.qualified_count,
       fetched_at = now()`,
    [state.source_year, state.source_url, state.last_modified, state.etag, state.content_sha256, state.qualified_count],
  );
}

export const NRC_LIST_COLUMNS = NRC_COLUMNS.filter((column) => column !== "description").join(", ");

export function rowToNrc(row: Record<string, unknown>, includeDescription = true): NrcReport | null {
  const seqnos = typeof row.seqnos === "string" ? row.seqnos : null;
  if (!seqnos) return null;
  return normalizeNrcStructuredRecord({
    seqnos,
    received_at: asText(row.received_at),
    received_on: asText(row.received_on)?.slice(0, 10) ?? null,
    call_type: asText(row.call_type),
    responsible_company: asText(row.responsible_company),
    responsible_org_type: asText(row.responsible_org_type),
    company_key: asText(row.company_key),
    incident_type: asText(row.incident_type),
    incident_cause: asText(row.incident_cause),
    incident_datetime: asText(row.incident_datetime),
    incident_dtg: asText(row.incident_dtg),
    description: includeDescription ? asText(row.description) : null,
    city: asText(row.city),
    state: asText(row.state),
    county: asText(row.county),
    latitude: asNumber(row.latitude),
    longitude: asNumber(row.longitude),
    potential: row.potential === true,
    offshore: asText(row.offshore),
    fire_involved: asText(row.fire_involved),
    any_evacuations: asText(row.any_evacuations),
    number_evacuated: asNumber(row.number_evacuated),
    any_injuries: asText(row.any_injuries),
    number_injured: asNumber(row.number_injured),
    any_fatalities: asText(row.any_fatalities),
    number_fatalities: asNumber(row.number_fatalities),
    federal_agencies: asText(row.federal_agencies),
    pipeline_type: asText(row.pipeline_type),
    dot_regulated: asText(row.dot_regulated),
    fixed_object_types: asStringList(row.fixed_object_types),
    platform_rig_name: asText(row.platform_rig_name),
    platform_letter: asText(row.platform_letter),
    location_area: asText(row.location_area),
    location_block: asText(row.location_block),
    ocsg_number: asText(row.ocsg_number),
    ocsp_number: asText(row.ocsp_number),
    materials: asMaterials(row.materials),
    match_reasons: asStringList(row.match_reasons),
    source_year: asNumber(row.source_year),
    source_url: asText(row.source_url),
    data_as_of: asText(row.data_as_of),
    content_hash: asText(row.content_hash) ?? "",
  });
}

export function nrcRowsForWrite(records: NrcReport[]): NrcReport[] {
  return dedupe(records.map((record) => sealNrcReport(normalizeNrcStructuredRecord(record))));
}

function dedupe(records: NrcReport[]): NrcReport[] {
  const byId = new Map<string, NrcReport>();
  for (const record of records) byId.set(record.seqnos, record);
  return [...byId.values()];
}

function columnText(record: NrcReport, column: (typeof NRC_COLUMNS)[number]): string | null {
  switch (column) {
    case "fixed_object_types":
    case "match_reasons":
      return JSON.stringify(record[column] ?? []);
    case "materials":
      return JSON.stringify(record.materials ?? []);
    case "potential":
      return record.potential ? "true" : "false";
    case "latitude":
    case "longitude":
    case "number_evacuated":
    case "number_injured":
    case "number_fatalities":
    case "source_year": {
      const value = record[column];
      return value == null ? null : String(value);
    }
    case "received_on":
      return record.received_on && /^\d{4}-\d{2}-\d{2}$/.test(record.received_on) ? record.received_on : null;
    default: {
      const value = record[column];
      if (typeof value === "string") return value;
      if (typeof value === "boolean") return value ? "true" : "false";
      return null;
    }
  }
}

function asText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
  return null;
}

function asStringList(value: unknown): string[] {
  if (typeof value === "string") {
    try {
      return asStringList(JSON.parse(value));
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function asMaterials(value: unknown): NrcMaterial[] {
  const parsed = typeof value === "string" ? safeJson(value) : value;
  if (!Array.isArray(parsed)) return [];
  const materials: NrcMaterial[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    materials.push({
      name: asText(row.name),
      chris_code: asText(row.chris_code),
      amount: asText(row.amount),
      unit: asText(row.unit),
      reached_water: asText(row.reached_water),
      amount_in_water: asText(row.amount_in_water),
      amount_in_water_unit: asText(row.amount_in_water_unit),
    });
  }
  return materials;
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}
