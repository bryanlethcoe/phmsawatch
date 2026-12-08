import { canQueryDatabase, ensureSchemaOnce, getPool, query } from "@/lib/db";
import { FOIA_SOURCE } from "@/lib/foia-inventory";
import { hideRemoved, matchFoiaText, type FoiaMatchLink } from "@/lib/foia-match";
import { refreshPublicData } from "@/lib/public-cache";

export interface FoiaRefreshFile {
  pageUrl: string;
  pageTitle: string;
  fileUrl: string;
  fileName: string;
  sizeBytes: number | null;
  text: string;
  missing?: boolean;
}

export interface FoiaRefreshResult {
  unchanged: boolean;
  added: number;
  linked: number;
  queued: number;
  hidden: number;
}

export async function applyFoiaRefresh(input: { htmlSha: string; files: FoiaRefreshFile[]; notFound?: string[] }): Promise<FoiaRefreshResult> {
  await ensureSchemaOnce();
  const pool = getPool();
  if (!pool || !canQueryDatabase()) {
    return { unchanged: false, added: 0, linked: 0, queued: 0, hidden: 0 };
  }
  const previous = await query<{ main_html_sha256: string | null }>(
    `SELECT main_html_sha256 FROM foia_crawl_state WHERE id = 'reading-room'`,
  );
  if (previous[0]?.main_html_sha256 === input.htmlSha && (input.notFound?.length ?? 0) === 0) {
    return { unchanged: true, added: 0, linked: 0, queued: 0, hidden: 0 };
  }

  const checkedAt = new Date();
  const client = await pool.connect();
  let added = 0;
  let linked = 0;
  let queued = 0;
  let hidden = 0;
  try {
    await client.query("BEGIN");
    const seenFiles = new Set<string>();
    for (const file of input.files) {
      if (file.missing || !file.fileUrl) {
        const hiddenNow = await client.query(`UPDATE foia_page SET http_status = 404, hidden_at = now() WHERE url = $1 AND hidden_at IS NULL`, [
          file.pageUrl,
        ]);
        hidden += hiddenNow.rowCount ?? 0;
        const docs = await client.query(
          `UPDATE foia_document SET hidden_at = now() WHERE page_url = $1 AND hidden_at IS NULL`,
          [file.pageUrl],
        );
        hidden += docs.rowCount ?? 0;
        continue;
      }
      seenFiles.add(file.fileUrl);
      await client.query(
        `INSERT INTO foia_page (url, title, http_status, last_seen_at)
         VALUES ($1, $2, 200, now())
         ON CONFLICT (url) DO UPDATE SET title = EXCLUDED.title, http_status = 200, last_seen_at = now(), hidden_at = NULL`,
        [file.pageUrl, file.pageTitle],
      );
      const id = `url-${Buffer.from(file.fileUrl).toString("base64url").slice(0, 40)}`;
      const existing = await client.query<{ id: string; classification: string }>(
        `SELECT id, classification FROM foia_document WHERE file_url = $1`,
        [file.fileUrl],
      );
      const prior = existing.rows[0];
      const documentId = prior?.id ?? id;
      const isNew = !prior;
      if (isNew) added += 1;
      await client.query(
        `INSERT INTO foia_document (
           id, page_url, file_url, file_name, title, source, size_bytes, classification, match_confidence, last_seen_at, hidden_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'unmatched', NULL, now(), NULL)
         ON CONFLICT (file_url) DO UPDATE SET
           page_url = EXCLUDED.page_url,
           file_name = EXCLUDED.file_name,
           title = EXCLUDED.title,
           size_bytes = COALESCE(EXCLUDED.size_bytes, foia_document.size_bytes),
           last_seen_at = now(),
           hidden_at = NULL`,
        [documentId, file.pageUrl, file.fileUrl, file.fileName, file.pageTitle, FOIA_SOURCE, file.sizeBytes],
      );
      const resolved = await resolveLinks(file.text);
      if (resolved.length === 0) {
        if (isNew || prior?.classification === "unmatched") {
          await client.query(
            `INSERT INTO foia_review (document_id, reason) VALUES ($1, $2)
             ON CONFLICT (document_id) DO UPDATE SET reason = EXCLUDED.reason`,
            [documentId, "No CPF, WMS activity id, or incident report number"],
          );
          queued += 1;
        }
      } else {
        for (const link of resolved) {
          await client.query(
            `INSERT INTO foia_document_link (document_id, link_type, target_id, match_method, match_confidence, reviewed)
             VALUES ($1, $2, $3, $4, 'high', true)
             ON CONFLICT (document_id, link_type, target_id) DO NOTHING`,
            [documentId, link.linkType, link.targetId, link.matchMethod],
          );
          linked += 1;
        }
        await client.query(`DELETE FROM foia_review WHERE document_id = $1`, [documentId]);
        const classification = resolved.some((link) => link.linkType === "case") ? "new_for_existing_case" : "new_for_existing_incident_only";
        if (isNew || prior?.classification === "unmatched") {
          await client.query(`UPDATE foia_document SET classification = $2, match_confidence = 'high' WHERE id = $1`, [
            documentId,
            classification,
          ]);
        }
      }
    }
    for (const url of input.notFound ?? []) {
      const pages = await client.query(`UPDATE foia_page SET http_status = 404, hidden_at = now() WHERE url = $1 AND hidden_at IS NULL`, [url]);
      hidden += pages.rowCount ?? 0;
    }
    const stale = await client.query<{ url: string; last_seen_at: Date; http_status: number | null }>(
      `SELECT url, last_seen_at, http_status FROM foia_page WHERE hidden_at IS NULL`,
    );
    for (const page of stale.rows) {
      if (hideRemoved({ httpStatus: page.http_status, lastSeenAt: new Date(page.last_seen_at), checkedAt })) {
        await client.query(`UPDATE foia_page SET hidden_at = now() WHERE url = $1`, [page.url]);
        const docs = await client.query(`UPDATE foia_document SET hidden_at = now() WHERE page_url = $1 AND hidden_at IS NULL`, [page.url]);
        hidden += (docs.rowCount ?? 0) + 1;
      }
    }
    const staleDocs = await client.query<{ file_url: string; last_seen_at: Date }>(
      `SELECT file_url, last_seen_at FROM foia_document WHERE hidden_at IS NULL`,
    );
    for (const document of staleDocs.rows) {
      if (seenFiles.has(document.file_url)) continue;
      if (hideRemoved({ httpStatus: null, lastSeenAt: new Date(document.last_seen_at), checkedAt })) {
        await client.query(`UPDATE foia_document SET hidden_at = now() WHERE file_url = $1 AND hidden_at IS NULL`, [document.file_url]);
        hidden += 1;
      }
    }
    await client.query(
      `INSERT INTO foia_crawl_state (id, main_html_sha256, checked_at) VALUES ('reading-room', $1, now())
       ON CONFLICT (id) DO UPDATE SET main_html_sha256 = EXCLUDED.main_html_sha256, checked_at = now()`,
      [input.htmlSha],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  refreshPublicData();
  return { unchanged: false, added, linked, queued, hidden };
}

async function resolveLinks(text: string): Promise<FoiaMatchLink[]> {
  const links = matchFoiaText(text);
  const resolved: FoiaMatchLink[] = [];
  for (const link of links) {
    if (link.targetId.startsWith("wms:")) {
      const wms = link.targetId.slice(4);
      const rows = await query<{ case_or_report_id: string }>(
        `SELECT case_or_report_id FROM entries WHERE wms_activity_id = $1 AND record_type = 'enforcement'`,
        [wms],
      );
      for (const row of rows) resolved.push({ ...link, targetId: row.case_or_report_id, linkType: "case" });
      continue;
    }
    if (link.linkType === "incident" && /^\d{8}$/.test(link.targetId)) {
      const rows = await query<{ case_or_report_id: string }>(
        `SELECT case_or_report_id FROM entries WHERE record_type = 'incident' AND case_or_report_id LIKE $1`,
        [`%-${link.targetId}`],
      );
      for (const row of rows) resolved.push({ ...link, targetId: row.case_or_report_id });
      continue;
    }
    const rows = await query<{ case_or_report_id: string }>(`SELECT case_or_report_id FROM entries WHERE case_or_report_id = $1`, [
      link.targetId,
    ]);
    if (rows.length > 0) resolved.push(link);
  }
  return resolved;
}

export async function foiaReviewQueue(): Promise<{ documentId: string; title: string; reason: string; pageUrl: string }[]> {
  await ensureSchemaOnce();
  return query(
    `SELECT r.document_id AS "documentId", d.title, r.reason, d.page_url AS "pageUrl"
     FROM foia_review r
     JOIN foia_document d ON d.id = r.document_id
     WHERE d.hidden_at IS NULL
     ORDER BY r.created_at DESC`,
  );
}
