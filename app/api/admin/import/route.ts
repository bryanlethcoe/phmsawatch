import { adminGuard, asRecord, json, readJson, requireDatabase, withErrors } from "@/lib/api";
import { importEntries, updateEnforcementLinks } from "@/lib/db";
import { parseRelatedIncidentReports, type RelatedIncidentReport } from "@/lib/incident-links";
import { normalizeNrcRecord } from "@/lib/nrc-record";
import { upsertNrcReports } from "@/lib/nrc-store";
import { normalizeRecord } from "@/lib/records";
import { wmsActivityId } from "@/lib/wms-activity";
import { refreshPublicData } from "@/lib/public-cache";
import type { NrcReport, PhmsaRecord } from "@/lib/types";

const MAX_ENTRIES = 1_000;

export async function POST(request: Request) {
  return withErrors("api/admin/import", async () => {
    const denied = adminGuard(request);
    if (denied) return denied;
    const unavailable = requireDatabase();
    if (unavailable) return unavailable;

    const body = asRecord(await readJson(request));
    if (!body) return json({ error: "Expected a JSON body." }, 400);
    if ("replaceExisting" in body && typeof body.replaceExisting !== "boolean") {
      return json({ error: "replaceExisting must be a boolean." }, 400);
    }
    const hasEntries = "entries" in body;
    const hasNrc = "nrc" in body;
    const hasLinks = "enforcement_links" in body;
    const kinds = [hasEntries, hasNrc, hasLinks].filter(Boolean).length;
    if (kinds !== 1) {
      return json(
        { error: "Send one of { entries } for PHMSA records, { nrc } for NRC notifications, or { enforcement_links } for incident-report references." },
        400,
      );
    }
    if (hasNrc) return importNrc(body);
    if (hasLinks) return importEnforcementLinks(body);
    return importPhmsa(body);
  });
}

async function importPhmsa(body: Record<string, unknown>) {
  if (!Array.isArray(body.entries)) return json({ error: "Expected { entries: Entry[] }." }, 400);
  if (body.entries.length === 0) return json({ error: "entries must contain at least one record." }, 400);
  if (body.entries.length > MAX_ENTRIES) return json({ error: `At most ${MAX_ENTRIES} entries per request.` }, 400);

  const records: PhmsaRecord[] = [];
  const invalid: { index: number; id: string | null }[] = [];
  body.entries.forEach((entry, index) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      invalid.push({ index, id: null });
      return;
    }
    const raw = entry as Partial<PhmsaRecord> & Record<string, unknown>;
    const record = normalizeRecord(raw);
    if (record) {
      const wms = wmsActivityId(raw);
      if (wms !== undefined) record.wms_activity_id = wms;
    }
    if (!record) {
      const id = "case_or_report_id" in entry && typeof entry.case_or_report_id === "string" ? entry.case_or_report_id : null;
      invalid.push({ index, id });
      return;
    }
    records.push(record);
  });
  if (invalid.length > 0) {
    return json(
      {
        error:
          "One or more entries are missing a case or report id, OpID, operator name, or record type. system_type may be null.",
        invalid: invalid.slice(0, 20),
      },
      400,
    );
  }

  const result = await importEntries(records, { replaceExisting: body.replaceExisting === true });
  refreshPublicData();
  return json({ ok: true, upserted: result.upserted, replaced: result.replaced });
}

async function importNrc(body: Record<string, unknown>) {
  if (!Array.isArray(body.nrc)) return json({ error: "Expected { nrc: NrcRecord[] }." }, 400);
  if (body.nrc.length === 0) return json({ error: "nrc must contain at least one record." }, 400);
  if (body.nrc.length > MAX_ENTRIES) return json({ error: `At most ${MAX_ENTRIES} NRC records per request.` }, 400);

  const records: NrcReport[] = [];
  const invalid: { index: number; seqnos: string | null }[] = [];
  body.nrc.forEach((entry, index) => {
    const record = normalizeNrcRecord(entry);
    if (!record) {
      const seqnos =
        entry && typeof entry === "object" && "seqnos" in entry && typeof entry.seqnos === "string" ? entry.seqnos : null;
      invalid.push({ index, seqnos });
      return;
    }
    records.push(record);
  });
  if (invalid.length > 0) {
    return json(
      {
        error:
          "One or more NRC records are missing SEQNOS or are outside the oil-and-gas subset (including drills). Caller and reporter fields are not accepted.",
        invalid: invalid.slice(0, 20),
      },
      400,
    );
  }

  const result = await upsertNrcReports(records, { replaceExisting: body.replaceExisting === true });
  refreshPublicData();
  return json({ ok: true, upserted: result.upserted, unchanged: result.unchanged, replaced: result.replaced });
}

async function importEnforcementLinks(body: Record<string, unknown>) {
  if (!Array.isArray(body.enforcement_links)) return json({ error: "Expected { enforcement_links: Link[] }." }, 400);
  if (body.enforcement_links.length === 0) return json({ error: "enforcement_links must contain at least one case." }, 400);
  if (body.enforcement_links.length > MAX_ENTRIES) {
    return json({ error: `At most ${MAX_ENTRIES} enforcement links per request.` }, 400);
  }
  const updates: { case_or_report_id: string; related_incident_reports: RelatedIncidentReport[] }[] = [];
  const invalid: { index: number; id: string | null }[] = [];
  body.enforcement_links.forEach((entry, index) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      invalid.push({ index, id: null });
      return;
    }
    const row = entry as Record<string, unknown>;
    const caseId = typeof row.case_or_report_id === "string" ? row.case_or_report_id.trim() : "";
    if (!caseId || !("related_incident_reports" in row) && !("report_number" in row) && !("Report_Number" in row)) {
      invalid.push({ index, id: caseId || null });
      return;
    }
    updates.push({ case_or_report_id: caseId, related_incident_reports: parseRelatedIncidentReports(row) });
  });
  if (invalid.length > 0) {
    return json(
      { error: "Each enforcement link needs a case_or_report_id and related_incident_reports or report_number.", invalid: invalid.slice(0, 20) },
      400,
    );
  }
  const result = await updateEnforcementLinks(updates);
  refreshPublicData();
  return json({ ok: true, updated: result.updated, missing: result.missing.slice(0, 20) });
}
