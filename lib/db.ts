import { readFileSync } from "node:fs";
import path from "node:path";
import { Pool, types, type PoolClient, type QueryResultRow } from "pg";
import { normalizeCfrSections } from "@/lib/cfr";
import { standardizePdfDisplayLabel } from "@/lib/enforcement-pdf-labels";
import { normalizeViolationCategories } from "@/lib/violation-categories";
import { parseRelatedIncidentReports, type RelatedIncidentReport } from "@/lib/incident-links";
import { SCHEMA_ADVISORY_LOCK, schemaMigrationStatements, schemaRevisionHash } from "@/lib/schema-sql";
import { loadSeed } from "@/lib/seed";
import type { PhmsaRecord } from "@/lib/types";

types.setTypeParser(1082, (value) => value);
types.setTypeParser(1700, (value) => (value == null ? null : Number(value)));
types.setTypeParser(20, (value) => Number(value));

const globalForPg = globalThis as unknown as { pgPool?: Pool };

let downUntil = 0;

export function databaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

export function canQueryDatabase(): boolean {
  return databaseConfigured() && Date.now() >= downUntil;
}

export function markDatabaseDown(ms = 20_000): void {
  downUntil = Date.now() + ms;
}

export function markDatabaseUp(): void {
  downUntil = 0;
}

function sslOption(connectionString: string): false | { rejectUnauthorized: boolean } {
  const lower = connectionString.toLowerCase();
  if (lower.includes("sslmode=disable")) return false;
  if (lower.includes("localhost") || lower.includes("127.0.0.1")) return false;
  return { rejectUnauthorized: false };
}

export function getPool(): Pool | null {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) return null;
  if (!globalForPg.pgPool) {
    const pool = new Pool({
      connectionString,
      max: 5,
      connectionTimeoutMillis: 4_000,
      idleTimeoutMillis: 20_000,
      ssl: sslOption(connectionString),
    });
    pool.on("error", (error) => {
      console.error("[phmsawatch] postgres pool error", error.message);
    });
    globalForPg.pgPool = pool;
  }
  return globalForPg.pgPool;
}

/** Public queries stop after 3 seconds so a filter cannot hold a Neon compute. */
const STATEMENT_TIMEOUT_MS = 3_000;

export async function query<T extends QueryResultRow>(text: string, params: unknown[] = []): Promise<T[]> {
  const pool = getPool();
  if (!pool) throw new Error("DATABASE_URL is not configured");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`SET LOCAL statement_timeout = ${STATEMENT_TIMEOUT_MS}`);
    const result = await client.query<T>(text, params);
    await client.query("COMMIT");
    markDatabaseUp();
    return result.rows;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err && typeof err.message === "string") return err.message;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

export async function logError(source: string, err: unknown, detail?: Record<string, unknown>): Promise<void> {
  const message = errorMessage(err);
  const stack = err instanceof Error ? err.stack : undefined;
  const pool = getPool();
  if (!pool) {
    console.error(`[phmsawatch] ${source}: ${message}`);
    return;
  }
  try {
    await pool.query(`INSERT INTO errors (source, message, detail) VALUES ($1, $2, $3::jsonb)`, [
      source.slice(0, 200),
      message.slice(0, 2000),
      JSON.stringify({ stack: stack?.slice(0, 4000), ...detail }),
    ]);
  } catch (logFailure) {
    const reason = logFailure instanceof Error ? logFailure.message : String(logFailure);
    console.error(`[phmsawatch] failed to log error from ${source}: ${message} (${reason})`);
  }
}

export function pgErrorCode(error: unknown): string | null {
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string") return error.code;
  return null;
}

async function appliedSchemaHash(pool: Pool): Promise<string | null> {
  try {
    const result = await pool.query<{ sql_hash: string }>("SELECT sql_hash FROM schema_revision WHERE id = 1");
    return result.rows[0]?.sql_hash ?? null;
  } catch (error) {
    if (pgErrorCode(error) === "42P01") return null;
    throw error;
  }
}

async function withSchemaLock(client: PoolClient, work: () => Promise<void>): Promise<void> {
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock($1::bigint)", [SCHEMA_ADVISORY_LOCK]);
    await work();
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  }
}

/** Read the revision inside an open schema lock. Missing table is "not applied", not a failure. */
async function appliedHashLocked(client: PoolClient): Promise<string | null> {
  await client.query("SAVEPOINT schema_hash");
  try {
    const result = await client.query<{ sql_hash: string }>("SELECT sql_hash FROM schema_revision WHERE id = 1");
    await client.query("RELEASE SAVEPOINT schema_hash");
    return result.rows[0]?.sql_hash ?? null;
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT schema_hash");
    if (pgErrorCode(error) === "42P01") return null;
    throw error;
  }
}

export async function ensureSchema(): Promise<void> {
  const pool = getPool();
  if (!pool) throw new Error("DATABASE_URL is not configured");
  const sql = readFileSync(path.join(process.cwd(), "sql", "schema.sql"), "utf8");
  const hash = schemaRevisionHash(sql);
  if ((await appliedSchemaHash(pool)) === hash) {
    markDatabaseUp();
    return;
  }

  // Each statement commits alone. A single script transaction kept AccessExclusiveLock
  // on foia_page (and earlier index ShareLocks) until the end, and deadlocked the
  // FOIA seed's row updates when crawlers opened several record pages at once.
  const client = await pool.connect();
  try {
    let applied = false;
    for (const statement of schemaMigrationStatements(sql)) {
      if (applied) break;
      await withSchemaLock(client, async () => {
        if ((await appliedHashLocked(client)) === hash) {
          applied = true;
          return;
        }
        await client.query(statement);
      });
    }
    if (!applied) {
      await withSchemaLock(client, async () => {
        if ((await appliedHashLocked(client)) === hash) return;
        await client.query(
          `INSERT INTO schema_revision (id, sql_hash) VALUES (1, $1)
           ON CONFLICT (id) DO UPDATE SET sql_hash = EXCLUDED.sql_hash, applied_at = now()`,
          [hash],
        );
      });
    }
    markDatabaseUp();
  } finally {
    client.release();
  }
}

let schemaReady: Promise<void> | null = null;

/**
 * Make sure this process has seen the current schema once.
 * When the stored hash matches, this is a single read and takes no table lock
 * stronger than AccessShareLock.
 */
export function ensureSchemaOnce(): Promise<void> {
  if (!databaseConfigured()) return Promise.resolve();
  if (!schemaReady) {
    schemaReady = ensureSchema().catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}

const ENTRY_COLUMNS = [
  "case_or_report_id",
  "record_type",
  "opid",
  "operator_name",
  "system_type",
  "pipeline_type_raw",
  "state",
  "region",
  "case_type",
  "how_discovered",
  "event_date",
  "closed_date",
  "latest_order_type",
  "latest_order_date",
  "title",
  "summary",
  "narrative",
  "violation_categories",
  "cfr_sections",
  "notice_actions",
  "cause",
  "subcause",
  "commodity",
  "city",
  "facility_name",
  "proposed_penalty",
  "assessed_penalty",
  "collected_penalty",
  "resolution_type",
  "resolution_date",
  "penalty_withdrawn_date",
  "penalty_reduction_basis",
  "status",
  "source_url",
  "source_page",
  "data_as_of",
  "fatalities",
  "injuries",
  "property_damage",
  "property_damage_current",
  "nrc_report_numbers",
  "related_incident_reports",
  "wms_activity_id",
] as const;

export function writtenCfrSections(record: PhmsaRecord): { singleRow: unknown; batch: string | null } {
  const index = ENTRY_COLUMNS.indexOf("cfr_sections");
  return { singleRow: entryParams(record)[index], batch: columnText(record, "cfr_sections") };
}

function entryParams(record: PhmsaRecord): unknown[] {
  return [
    record.case_or_report_id,
    record.record_type,
    record.opid,
    record.operator_name,
    record.system_type,
    record.pipeline_type_raw,
    record.state,
    record.region,
    record.case_type,
    record.how_discovered,
    record.date,
    record.closed_date,
    record.latest_order_type,
    record.latest_order_date,
    record.title,
    record.summary,
    record.narrative ?? null,
    storedViolationCategories(record.violation_categories),
    storedCfrSections(record.cfr_sections),
    record.notice_actions,
    record.cause,
    record.subcause,
    record.commodity,
    record.city,
    record.facility_name,
    record.proposed_penalty,
    record.assessed_penalty,
    record.collected_penalty,
    record.resolution_type ?? null,
    record.resolution_date ?? null,
    record.penalty_withdrawn_date ?? null,
    record.penalty_reduction_basis == null ? null : pgTextArray(record.penalty_reduction_basis),
    record.status,
    record.source_url,
    record.source_page,
    record.data_as_of,
    record.fatalities,
    record.injuries,
    record.property_damage,
    record.property_damage_current ?? null,
    record.nrc_report_numbers == null ? null : pgTextArray(record.nrc_report_numbers),
    record.related_incident_reports == null ? null : JSON.stringify(record.related_incident_reports),
    record.wms_activity_id ?? null,
  ];
}

function storedCfrSections(values: readonly unknown[] | null | undefined): string {
  return JSON.stringify(normalizeCfrSections(values ?? []));
}

function storedViolationCategories(values: readonly unknown[] | null | undefined): string {
  return JSON.stringify(normalizeViolationCategories(values ?? []));
}

export function writtenViolationCategories(record: PhmsaRecord): { singleRow: unknown; batch: string | null } {
  const index = ENTRY_COLUMNS.indexOf("violation_categories");
  return { singleRow: entryParams(record)[index], batch: columnText(record, "violation_categories") };
}

function pgTextArray(values: string[]): string {
  return `{${values.map((value) => `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",")}}`;
}

const PRESERVE_WHEN_NULL = [
  "nrc_report_numbers",
  "related_incident_reports",
  "property_damage_current",
  "resolution_type",
  "resolution_date",
  "penalty_withdrawn_date",
  "penalty_reduction_basis",
  "wms_activity_id",
] as const satisfies readonly (keyof PhmsaRecord)[];

const PRESERVE_WHEN_BLANK = ["narrative"] as const satisfies readonly (keyof PhmsaRecord)[];

const LEFT_UNTOUCHED = ["pdf_url", "pdf_documents"] as const satisfies readonly (keyof PhmsaRecord)[];

type OptionalRecordKey = {
  [K in keyof PhmsaRecord]-?: undefined extends PhmsaRecord[K] ? K : never;
}[keyof PhmsaRecord];

type ImportPolicy = (typeof PRESERVE_WHEN_NULL)[number] | (typeof PRESERVE_WHEN_BLANK)[number] | (typeof LEFT_UNTOUCHED)[number];
type UnclassifiedOptionalField = Exclude<OptionalRecordKey, ImportPolicy>;
type UnknownImportPolicy = Exclude<ImportPolicy, OptionalRecordKey>;
type UntouchedWrittenOnImport = Extract<(typeof LEFT_UNTOUCHED)[number], (typeof ENTRY_COLUMNS)[number]>;

export const omittedImportFieldsAreClassified: [UnclassifiedOptionalField, UnknownImportPolicy, UntouchedWrittenOnImport] extends [
  never,
  never,
  never,
]
  ? true
  : never = true;

function conflictAssignments(): string {
  const preserveNull = new Set<string>(PRESERVE_WHEN_NULL);
  const preserveBlank = new Set<string>(PRESERVE_WHEN_BLANK);
  return ENTRY_COLUMNS.filter((column) => column !== "case_or_report_id")
    .map((column) => {
      if (preserveBlank.has(column)) {
        return `${column} = CASE WHEN EXCLUDED.${column} IS NULL OR btrim(EXCLUDED.${column}) = '' THEN entries.${column} ELSE EXCLUDED.${column} END`;
      }
      if (preserveNull.has(column)) {
        return `${column} = COALESCE(EXCLUDED.${column}, entries.${column})`;
      }
      return `${column} = EXCLUDED.${column}`;
    })
    .join(", ");
}

export function entryConflictSql(): string {
  return conflictAssignments();
}

function upsertSql(): string {
  const columns = ENTRY_COLUMNS.join(", ");
  const values = ENTRY_COLUMNS.map((column, index) => {
    if (column === "violation_categories" || column === "cfr_sections") return `$${index + 1}::jsonb`;
    return `$${index + 1}`;
  }).join(", ");
  return `INSERT INTO entries (${columns}) VALUES (${values}) ON CONFLICT (case_or_report_id) DO UPDATE SET ${conflictAssignments()}, updated_at = now()`;
}

const UPSERT_ENTRY = upsertSql();

export async function upsertEntry(record: PhmsaRecord): Promise<void> {
  await query(UPSERT_ENTRY, entryParams(record));
}

/** Insert a new filing, or refresh identifying fields on an existing one without wiping penalties or citations. */
export async function promoteEntry(record: PhmsaRecord): Promise<"inserted" | "updated"> {
  const existing = await query<{ case_or_report_id: string }>(
    `SELECT case_or_report_id FROM entries WHERE case_or_report_id = $1`,
    [record.case_or_report_id],
  );
  if (existing.length === 0) {
    await upsertEntry(record);
    return "inserted";
  }
  await query(
    `UPDATE entries SET
       operator_name = COALESCE($2, operator_name),
       opid = COALESCE($3, opid),
       system_type = COALESCE($4, system_type),
       state = COALESCE($5, state),
       region = COALESCE($6, region),
       event_date = COALESCE($7::date, event_date),
       title = COALESCE($8, title),
       summary = CASE WHEN $9 IS NULL OR $9 = '' THEN summary ELSE $9 END,
       status = COALESCE($10, status),
       source_url = COALESCE($11, source_url),
       updated_at = now()
     WHERE case_or_report_id = $1`,
    [
      record.case_or_report_id,
      record.operator_name,
      record.opid,
      record.system_type,
      record.state,
      record.region,
      record.date,
      record.title,
      record.summary,
      record.status,
      record.source_url,
    ],
  );
  return "updated";
}

export async function seedFromFile(): Promise<{ upserted: number }> {
  const { records } = loadSeed();
  const result = await importEntries(records);
  return { upserted: result.upserted };
}

const COLUMN_CASTS: Partial<Record<(typeof ENTRY_COLUMNS)[number], string>> = {
  event_date: "date",
  closed_date: "date",
  latest_order_date: "date",
  violation_categories: "jsonb",
  cfr_sections: "jsonb",
  proposed_penalty: "numeric",
  assessed_penalty: "numeric",
  collected_penalty: "numeric",
  resolution_date: "date",
  penalty_withdrawn_date: "date",
  penalty_reduction_basis: "text[]",
  property_damage: "numeric",
  property_damage_current: "numeric",
  fatalities: "int",
  injuries: "int",
  nrc_report_numbers: "text[]",
  related_incident_reports: "jsonb",
};

function batchUpsertSql(): string {
  const names = ENTRY_COLUMNS.join(", ");
  const args = ENTRY_COLUMNS.map((_, index) => `$${index + 1}::text[]`).join(", ");
  const projected = ENTRY_COLUMNS.map((column) => {
    const cast = COLUMN_CASTS[column];
    return cast ? `t.${column}::${cast}` : `t.${column}`;
  }).join(", ");
  return `INSERT INTO entries (${names})
    SELECT ${projected}
    FROM unnest(${args}) AS t(${names})
    ON CONFLICT (case_or_report_id) DO UPDATE SET ${conflictAssignments()}, updated_at = now()`;
}

const BATCH_UPSERT = batchUpsertSql();

function columnText(record: PhmsaRecord, column: (typeof ENTRY_COLUMNS)[number]): string | null {
  switch (column) {
    case "violation_categories":
      return storedViolationCategories(record.violation_categories);
    case "cfr_sections":
      return storedCfrSections(record.cfr_sections);
    case "event_date":
    case "closed_date":
    case "latest_order_date":
    case "resolution_date":
    case "penalty_withdrawn_date": {
      const value = record[column === "event_date" ? "date" : column];
      return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
    }
    case "penalty_reduction_basis":
      return record.penalty_reduction_basis == null ? null : pgTextArray(record.penalty_reduction_basis);
    case "proposed_penalty":
    case "assessed_penalty":
    case "collected_penalty":
    case "fatalities":
    case "injuries":
    case "property_damage":
    case "property_damage_current": {
      const value = record[column];
      return value == null ? null : String(value);
    }
    case "system_type":
      return record.system_type;
    case "nrc_report_numbers":
      return record.nrc_report_numbers == null ? null : pgTextArray(record.nrc_report_numbers);
    case "related_incident_reports":
      return record.related_incident_reports == null ? null : JSON.stringify(record.related_incident_reports);
    default: {
      const value = record[column as keyof PhmsaRecord];
      if (value == null) return null;
      return typeof value === "string" ? value : null;
    }
  }
}

function dedupeRecords(records: PhmsaRecord[]): PhmsaRecord[] {
  const byId = new Map<string, PhmsaRecord>();
  for (const record of records) byId.set(record.case_or_report_id, record);
  return [...byId.values()];
}

/**
 * Upsert a batch in one statement.
 * `replaceExisting` deletes every current row in the same transaction before the insert,
 * so the first chunk of a full-archive load can drop the old unprefixed incident ids.
 */
export async function importEntries(
  records: PhmsaRecord[],
  options: { replaceExisting?: boolean } = {},
): Promise<{ upserted: number; replaced: boolean }> {
  await ensureSchema();
  const pool = getPool();
  if (!pool) throw new Error("DATABASE_URL is not configured");
  const deduped = dedupeRecords(records);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (options.replaceExisting) {
      await client.query("DELETE FROM entries");
    }
    if (deduped.length > 0) {
      const arrays = ENTRY_COLUMNS.map((column) => deduped.map((record) => columnText(record, column)));
      await client.query(BATCH_UPSERT, arrays);
    }
    await client.query("COMMIT");
    markDatabaseUp();
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return { upserted: deduped.length, replaced: Boolean(options.replaceExisting) };
}

export interface EntryRow extends QueryResultRow {
  case_or_report_id: string;
  record_type: string;
  opid: string;
  operator_name: string;
  system_type: string | null;
  pipeline_type_raw: string | null;
  state: string | null;
  region: string | null;
  case_type: string | null;
  how_discovered: string | null;
  event_date: string | null;
  closed_date: string | null;
  latest_order_type: string | null;
  latest_order_date: string | null;
  title: string;
  summary: string | null;
  narrative?: string | null;
  violation_categories: string[] | null;
  cfr_sections: string[] | null;
  notice_actions: string | null;
  cause: string | null;
  subcause: string | null;
  commodity: string | null;
  city: string | null;
  facility_name: string | null;
  proposed_penalty: number | null;
  assessed_penalty: number | null;
  collected_penalty: number | null;
  resolution_type?: string | null;
  resolution_date?: string | null;
  penalty_withdrawn_date?: string | null;
  penalty_reduction_basis?: string[] | null;
  status: string | null;
  source_url: string | null;
  source_page: string | null;
  data_as_of: string | null;
  fatalities: number | null;
  injuries: number | null;
  property_damage: number | null;
  property_damage_current?: number | null;
  wms_activity_id?: string | null;
  pdf_url?: string | null;
  pdf_documents?: unknown;
  nrc_report_numbers?: string[] | null;
  related_incident_reports?: unknown;
}

export function rowToRecord(row: EntryRow): PhmsaRecord | null {
  if (row.record_type !== "enforcement" && row.record_type !== "incident") return null;
  return {
    opid: row.opid,
    operator_name: row.operator_name,
    system_type: row.system_type,
    pipeline_type_raw: row.pipeline_type_raw,
    state: row.state,
    region: row.region,
    record_type: row.record_type,
    case_or_report_id: row.case_or_report_id,
    case_type: row.case_type,
    how_discovered: row.how_discovered,
    date: row.event_date,
    closed_date: row.closed_date,
    latest_order_type: row.latest_order_type,
    latest_order_date: row.latest_order_date,
    title: row.title,
    summary: row.summary ?? "",
    narrative: row.narrative ?? null,
    violation_categories: normalizeViolationCategories(row.violation_categories ?? []),
    cfr_sections: normalizeCfrSections(row.cfr_sections ?? []),
    notice_actions: row.notice_actions,
    cause: row.cause,
    subcause: row.subcause,
    commodity: row.commodity,
    city: row.city,
    facility_name: row.facility_name,
    proposed_penalty: row.proposed_penalty,
    assessed_penalty: row.assessed_penalty,
    collected_penalty: row.collected_penalty,
    resolution_type: row.resolution_type ?? null,
    resolution_date: row.resolution_date ?? null,
    penalty_withdrawn_date: row.penalty_withdrawn_date ?? null,
    penalty_reduction_basis: row.penalty_reduction_basis ?? null,
    status: row.status,
    source_url: row.source_url,
    source_page: row.source_page,
    data_as_of: row.data_as_of,
    fatalities: row.fatalities,
    injuries: row.injuries,
    property_damage: row.property_damage,
    wms_activity_id: row.wms_activity_id,
    pdf_url: row.pdf_url ?? null,
    pdf_documents: pdfDocumentsFromJson(row.pdf_documents),
    nrc_report_numbers: row.nrc_report_numbers === undefined ? undefined : (row.nrc_report_numbers ?? null),
    related_incident_reports:
      row.related_incident_reports === undefined ? undefined : relatedReportsFromJson(row.related_incident_reports),
  };
}

/**
 * List and pagination selects. Narrative, the filing summary, and the PDF
 * document list stay off these queries. List cards use the title and pdf_url.
 */
const LIST_ENTRY_COLUMNS = ENTRY_COLUMNS.filter(
  (column) =>
    column !== "narrative" &&
    column !== "nrc_report_numbers" &&
    column !== "summary" &&
    column !== "property_damage_current" &&
    column !== "wms_activity_id",
);

export const ENTRY_SELECT_LIST = `${LIST_ENTRY_COLUMNS.join(", ")}, pdf_url`;

/** Record detail. Includes the summary, the operator narrative, and any NRC report numbers. */
export const ENTRY_DETAIL_SELECT_LIST = `${ENTRY_SELECT_LIST}, summary, narrative, nrc_report_numbers, wms_activity_id`;

export async function updateEnforcementLinks(
  updates: { case_or_report_id: string; related_incident_reports: RelatedIncidentReport[] }[],
): Promise<{ updated: number; missing: string[] }> {
  await ensureSchema();
  const pool = getPool();
  if (!pool) throw new Error("DATABASE_URL is not configured");
  const client = await pool.connect();
  const missing: string[] = [];
  let updated = 0;
  try {
    await client.query("BEGIN");
    for (const update of updates) {
      const result = await client.query(
        `UPDATE entries
         SET related_incident_reports = $2::jsonb, updated_at = now()
         WHERE case_or_report_id = $1 AND record_type = 'enforcement'`,
        [update.case_or_report_id, JSON.stringify(update.related_incident_reports)],
      );
      if ((result.rowCount ?? 0) > 0) updated += 1;
      else missing.push(update.case_or_report_id);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return { updated, missing };
}

function relatedReportsFromJson(value: unknown): RelatedIncidentReport[] | null {
  if (value == null) return null;
  const parsed = typeof value === "string" ? safeJson(value) : value;
  if (!Array.isArray(parsed)) return [];
  return parseRelatedIncidentReports({ related_incident_reports: parsed });
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function pdfDocumentsFromJson(value: unknown): { label: string; url: string }[] {
  if (!Array.isArray(value)) return [];
  const documents: { label: string; url: string }[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const label = "label" in item && typeof item.label === "string" ? standardizePdfDisplayLabel(item.label) : "";
    const url = "url" in item && typeof item.url === "string" ? item.url.trim() : "";
    if (!label || !url) continue;
    documents.push({ label, url });
  }
  return documents;
}
