import { createHash } from "node:crypto";
import { cronGuard, json, withErrors } from "@/lib/api";
import { refreshPublicData } from "@/lib/public-cache";
import { ensureSchema } from "@/lib/db";
import { buildNrcRecords, nrcWorkbookUrl } from "@/lib/nrc-build";
import { getNrcSourceState, saveNrcSourceState, upsertNrcReports } from "@/lib/nrc-store";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const MAX_BYTES = 40 * 1024 * 1024;

export async function GET(request: Request) {
  return run(request);
}

export async function POST(request: Request) {
  return run(request);
}

async function run(request: Request) {
  return withErrors("api/cron/nrc", async () => {
    const denied = cronGuard(request);
    if (denied) return denied;
    await ensureSchema();

    const year = new Date().getUTCFullYear();
    const url = nrcWorkbookUrl(year);
    const state = await getNrcSourceState(year);
    const head = await fetch(url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(20_000) }).catch(() => null);
    const lastModified = head?.ok ? head.headers.get("last-modified") : null;
    if (lastModified && state?.last_modified === lastModified) {
      return json({ ok: true, skipped: true, reason: "Last-Modified unchanged", year, lastModified });
    }

    const response = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(60_000) });
    if (!response.ok) return json({ error: `NRC workbook download failed (${response.status}).` }, 502);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > MAX_BYTES) return json({ error: "NRC workbook is larger than the cron size cap." }, 502);
    if (bytes.byteLength < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
      return json({ error: "NRC workbook download was not a spreadsheet." }, 502);
    }
    const sha = createHash("sha256").update(bytes).digest("hex");
    const modified = response.headers.get("last-modified") ?? lastModified;
    if (!modified && state?.content_sha256 === sha) {
      return json({ ok: true, skipped: true, reason: "Workbook bytes unchanged", year });
    }

    // buildNrcRecords redacts free text before content_hash. onlyChanged compares
    // that hash, so an already-redacted row is not replaced with the raw workbook.
    const built = buildNrcRecords(bytes, { year, sourceUrl: url, dataAsOf: modified });
    const result = await upsertNrcReports(built.records, { onlyChanged: true });
    if (result.upserted > 0) refreshPublicData();
    await saveNrcSourceState({
      source_year: year,
      source_url: url,
      last_modified: modified,
      etag: response.headers.get("etag"),
      content_sha256: sha,
      qualified_count: built.qualified,
    });
    return json({
      ok: true,
      skipped: false,
      year,
      scanned: built.scanned,
      drills: built.drills,
      qualified: built.qualified,
      upserted: result.upserted,
      unchanged: result.unchanged,
      lastModified: modified,
    });
  });
}
