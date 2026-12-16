import { canQueryDatabase, ensureSchemaOnce, getPool, query } from "@/lib/db";
import {
  FOIA_SOURCE,
  foiaInventoryHash,
  foiaPages,
  foiaRecordNote,
  foiaShownOnRecord,
  loadFoiaInventory,
  type FoiaDocumentSeed,
  type FoiaLinkType,
} from "@/lib/foia-inventory";
import type { FoiaCatalogItem } from "@/lib/foia-group";
import { remember } from "@/lib/public-cache";

export interface FoiaRecordDocument {
  id: string;
  title: string;
  source: typeof FOIA_SOURCE;
  pageUrl: string;
  fileUrl: string;
  fileName: string;
  documentDate: string | null;
  sizeBytes: number | null;
  pageCount: number | null;
  isScanned: boolean;
  isCompilation: boolean;
  operatorRedacted: boolean;
  matchConfidence: "high" | "medium" | "low" | null;
  note: string | null;
}

interface FoiaRow {
  id: string;
  title: string;
  source: string;
  page_url: string;
  file_url: string;
  file_name: string | null;
  document_date: string | null;
  size_bytes: string | number | null;
  page_count: number | null;
  is_scanned: boolean;
  is_compilation: boolean;
  operator_redacted: boolean;
  match_confidence: "high" | "medium" | "low" | null;
  classification: string;
  hidden_at: string | null;
}

/** Held for the whole seed transaction so two record pages cannot upsert the same rows at once. */
const FOIA_SEED_LOCK = 814240016;
const FOIA_SEED_ID = "inventory-seed";

let seeded: Promise<void> | null = null;

export function ensureFoiaSeeded(): Promise<void> {
  if (!canQueryDatabase()) return Promise.resolve();
  if (!seeded) {
    seeded = seedFoiaInventory()
      .then(() => undefined)
      .catch((error: unknown) => {
        seeded = null;
        throw error;
      });
  }
  return seeded;
}

async function storedInventoryHash(): Promise<string | null> {
  const rows = await query<{ main_html_sha256: string | null }>(
    `SELECT main_html_sha256 FROM foia_crawl_state WHERE id = $1`,
    [FOIA_SEED_ID],
  );
  return rows[0]?.main_html_sha256 ?? null;
}

export async function seedFoiaInventory(): Promise<{ documents: number; links: number; skipped: boolean }> {
  await ensureSchemaOnce();
  const pool = getPool();
  const documents = loadFoiaInventory();
  const hash = foiaInventoryHash(documents);
  if (!pool) return { documents: 0, links: 0, skipped: true };
  // Record pages call this on every cold start. Rewriting every row there deadlocked
  // with the schema script's AccessExclusiveLock on foia_page.
  if ((await storedInventoryHash()) === hash) return { documents: documents.length, links: 0, skipped: true };
  const client = await pool.connect();
  let links = 0;
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1::bigint)", [FOIA_SEED_LOCK]);
    const current = await client.query<{ main_html_sha256: string | null }>(
      `SELECT main_html_sha256 FROM foia_crawl_state WHERE id = $1`,
      [FOIA_SEED_ID],
    );
    if (current.rows[0]?.main_html_sha256 === hash) {
      await client.query("COMMIT");
      return { documents: documents.length, links: 0, skipped: true };
    }
    for (const page of foiaPages(documents)) {
      await client.query(
        `INSERT INTO foia_page (url, title, operator_heading, section, parent_url)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (url) DO UPDATE SET
           title = EXCLUDED.title,
           operator_heading = EXCLUDED.operator_heading,
           section = EXCLUDED.section,
           parent_url = EXCLUDED.parent_url,
           last_seen_at = now()`,
        [page.url, page.title, page.operator_heading, page.section, page.parent_url],
      );
    }
    for (const document of documents) {
      const documentId = await upsertDocument(client, document);
      await client.query(`DELETE FROM foia_document_link WHERE document_id = $1 AND origin = 'seed'`, [documentId]);
      for (const link of document.links) {
        links += 1;
        await client.query(
          `INSERT INTO foia_document_link (document_id, link_type, target_id, match_method, match_confidence, reviewed, origin)
           VALUES ($1, $2, $3, $4, $5, true, 'seed')
           ON CONFLICT (document_id, link_type, target_id) DO UPDATE SET
             match_method = EXCLUDED.match_method,
             match_confidence = EXCLUDED.match_confidence,
             origin = CASE WHEN foia_document_link.origin = 'seed' THEN 'seed' ELSE foia_document_link.origin END`,
          [documentId, link.link_type, link.target_id, link.match_method, link.match_confidence],
        );
      }
    }
    await client.query(
      `INSERT INTO foia_crawl_state (id, main_html_sha256, checked_at) VALUES ($1, $2, now())
       ON CONFLICT (id) DO UPDATE SET main_html_sha256 = EXCLUDED.main_html_sha256, checked_at = now()`,
      [FOIA_SEED_ID, hash],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return { documents: documents.length, links, skipped: false };
}

async function upsertDocument(
  client: { query: (sql: string, params: unknown[]) => Promise<{ rows?: { id: string }[] }> },
  document: FoiaDocumentSeed,
): Promise<string> {
  const inserted = await client.query(
    `INSERT INTO foia_document (
       id, page_url, file_url, file_name, file_type, title, source, document_date, size_bytes, page_count,
       sha256, is_scanned, is_compilation, operator_redacted, duplicate_of, classification, match_method,
       match_confidence, wms_activity_id, notes
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
       $11, $12, $13, $14, $15, $16, $17, $18, $19, $20
     )
     ON CONFLICT (file_url) DO UPDATE SET
       page_url = EXCLUDED.page_url,
       file_name = EXCLUDED.file_name,
       file_type = EXCLUDED.file_type,
       title = EXCLUDED.title,
       document_date = EXCLUDED.document_date,
       size_bytes = EXCLUDED.size_bytes,
       page_count = EXCLUDED.page_count,
       sha256 = COALESCE(EXCLUDED.sha256, foia_document.sha256),
       is_scanned = EXCLUDED.is_scanned,
       is_compilation = EXCLUDED.is_compilation,
       operator_redacted = EXCLUDED.operator_redacted,
       duplicate_of = EXCLUDED.duplicate_of,
       classification = EXCLUDED.classification,
       match_method = EXCLUDED.match_method,
       match_confidence = EXCLUDED.match_confidence,
       wms_activity_id = COALESCE(EXCLUDED.wms_activity_id, foia_document.wms_activity_id),
       notes = EXCLUDED.notes,
       last_seen_at = now()
     RETURNING id`,
    [
      document.id,
      document.page_url,
      document.file_url,
      document.file_name,
      document.file_type,
      document.title,
      document.source,
      document.document_date,
      document.size_bytes,
      document.page_count,
      document.sha256,
      document.is_scanned,
      document.is_compilation,
      document.operator_redacted,
      document.duplicate_of,
      document.classification,
      document.match_method,
      document.match_confidence,
      document.wms_activity_id,
      document.notes,
    ],
  );
  return inserted.rows?.[0]?.id ?? document.id;
}

export async function foiaCatalog(): Promise<FoiaCatalogItem[]> {
  if (!canQueryDatabase()) return [];
  return remember(["foia-catalog-v2"], loadFoiaCatalog);
}

async function loadFoiaCatalog(): Promise<FoiaCatalogItem[]> {
  await ensureFoiaSeeded();
  const rows = await query<FoiaCatalogRow>(
    `SELECT d.id, d.title, d.source, d.page_url, d.file_url, d.file_name, d.document_date, d.size_bytes, d.page_count,
            d.is_scanned, d.is_compilation, d.operator_redacted, d.match_confidence, d.classification, d.hidden_at::text,
            p.operator_heading, l.link_type, l.target_id, e.opid, e.operator_name, e.title AS record_title
     FROM foia_document d
     JOIN foia_page p ON p.url = d.page_url
     LEFT JOIN foia_document_link l ON l.document_id = d.id
     LEFT JOIN entries e ON e.case_or_report_id = l.target_id AND l.link_type IN ('case', 'incident')
     WHERE d.hidden_at IS NULL AND p.hidden_at IS NULL
     ORDER BY d.title ASC, l.target_id ASC`,
  );
  const byId = new Map<string, FoiaCatalogItem>();
  for (const row of rows) {
    if (!foiaShownOnRecord(row)) continue;
    const item = byId.get(row.id) ?? { ...toRecordDocument(row), operatorHeading: row.operator_heading ?? "", classification: row.classification, links: [] };
    if (row.link_type === "case" || row.link_type === "incident" || row.link_type === "operator" || row.link_type === "nrc") {
      if (row.target_id) {
        item.links.push({
          linkType: row.link_type,
          targetId: row.target_id,
          opid: row.opid,
          operatorName: row.operator_name,
          recordTitle: row.record_title,
        });
      }
    }
    byId.set(row.id, item);
  }
  return [...byId.values()];
}

interface FoiaCatalogRow extends FoiaRow {
  operator_heading: string | null;
  link_type: string | null;
  target_id: string | null;
  opid: string | null;
  operator_name: string | null;
  record_title: string | null;
}

export async function foiaForRecord(linkType: Extract<FoiaLinkType, "case" | "incident">, targetId: string): Promise<FoiaRecordDocument[]> {
  if (!canQueryDatabase()) return [];
  return remember(["foia-record-v2", linkType, targetId], () => loadFoiaForRecord(linkType, targetId));
}

async function loadFoiaForRecord(linkType: "case" | "incident", targetId: string): Promise<FoiaRecordDocument[]> {
  await ensureFoiaSeeded();
  const rows = await query<FoiaRow>(
    `SELECT d.id, d.title, d.source, d.page_url, d.file_url, d.file_name, d.document_date, d.size_bytes, d.page_count,
            d.is_scanned, d.is_compilation, d.operator_redacted, d.match_confidence, d.classification, d.hidden_at::text
     FROM foia_document d
     JOIN foia_document_link l ON l.document_id = d.id
     WHERE l.link_type = $1 AND l.target_id = $2 AND d.hidden_at IS NULL
     ORDER BY d.title ASC`,
    [linkType, targetId],
  );
  return rows.filter(foiaShownOnRecord).map(toRecordDocument);
}

function toRecordDocument(row: FoiaRow): FoiaRecordDocument {
  const sizeBytes = row.size_bytes == null ? null : Number(row.size_bytes);
  return {
    id: row.id,
    title: row.title,
    source: FOIA_SOURCE,
    pageUrl: row.page_url,
    fileUrl: row.file_url,
    fileName: row.file_name ?? "",
    documentDate: row.document_date,
    sizeBytes: Number.isFinite(sizeBytes) ? sizeBytes : null,
    pageCount: row.page_count,
    isScanned: row.is_scanned,
    isCompilation: row.is_compilation,
    operatorRedacted: row.operator_redacted,
    matchConfidence: row.match_confidence,
    note: foiaRecordNote(row),
  };
}
