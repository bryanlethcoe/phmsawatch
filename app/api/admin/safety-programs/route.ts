import { adminGuard, asRecord, json, readJson, requireDatabase, withErrors } from "@/lib/api";
import { SAFETY_PROGRAMS, type SafetyProgram, type SafetyProgramCell, type SafetyProgramRow } from "@/lib/company-families";
import { storeSafetyProgramRows } from "@/lib/company-store";
import { refreshPublicData } from "@/lib/public-cache";
import { collapseNameSpaces } from "@/lib/text-normalize";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_ROWS = 1_000;

/**
 * Rebuild company families from PHMSA Safety Program rows.
 * Bearer ADMIN_TOKEN. Chunks are at most 1000 wide rows.
 * The first chunk sends replace: true. The last chunk sends rebuild: true.
 * data/company-overrides.json is applied on every rebuild.
 */
export async function POST(request: Request) {
  return withErrors("api/admin/safety-programs", async () => {
    const denied = adminGuard(request);
    if (denied) return denied;
    const unavailable = requireDatabase();
    if (unavailable) return unavailable;
    const body = asRecord(await readJson(request));
    if (!body) return json({ error: "Expected a JSON body." }, 400);
    const snapshotId = typeof body.snapshot_id === "string" ? body.snapshot_id.trim() : "";
    if (!snapshotId) return json({ error: "snapshot_id is required." }, 400);
    if (!Array.isArray(body.rows)) return json({ error: "Expected { rows: SafetyProgramRow[] }." }, 400);
    if (body.rows.length > MAX_ROWS) return json({ error: `At most ${MAX_ROWS} rows per request.` }, 400);
    const rows: SafetyProgramRow[] = [];
    for (const [index, entry] of body.rows.entries()) {
      const row = parseRow(entry);
      if (!row) return json({ error: `Row ${index} is missing submitting_opid.` }, 400);
      rows.push(row);
    }
    const result = await storeSafetyProgramRows(rows, {
      snapshotId,
      replace: body.replace === true,
      rebuild: body.rebuild === true,
    });
    if (body.rebuild === true) refreshPublicData();
    return json({ ok: true, snapshot_id: snapshotId, link_rows: result.stored, families: result.families, opids: result.opids });
  });
}

function parseRow(entry: unknown): SafetyProgramRow | null {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const raw = entry as Record<string, unknown>;
  const submitting = text(raw.submitting_opid);
  if (!submitting) return null;
  const programs: SafetyProgramRow["programs"] = {};
  const source = raw.programs;
  if (source && typeof source === "object" && !Array.isArray(source)) {
    for (const program of SAFETY_PROGRAMS) {
      const cell = (source as Record<string, unknown>)[program];
      const parsed = parseCell(cell);
      if (parsed) programs[program as SafetyProgram] = parsed;
    }
  }
  return {
    submitting_opid: submitting,
    submitting_name: collapseNameSpaces(text(raw.submitting_name)),
    submitting_status: text(raw.submitting_status),
    system_type: text(raw.system_type),
    record_source: text(raw.record_source),
    record_created: text(raw.record_created),
    data_as_of: text(raw.data_as_of),
    programs,
  };
}

function parseCell(value: unknown): SafetyProgramCell | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const primary = text(raw.primary_opid);
  if (!primary) return null;
  return {
    primary_opid: primary,
    primary_name: collapseNameSpaces(text(raw.primary_name)),
    status: text(raw.status),
    enter_date: text(raw.enter_date),
    exit_date: text(raw.exit_date),
  };
}

function text(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}
