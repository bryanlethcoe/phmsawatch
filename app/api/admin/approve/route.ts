import { adminGuard, asRecord, asString, json, readJson, requireDatabase, withErrors } from "@/lib/api";
import { promoteEntry, query } from "@/lib/db";
import { refreshPublicData } from "@/lib/public-cache";
import { isRecordType } from "@/lib/records";
import type { PhmsaRecord } from "@/lib/types";

interface SubmissionRow {
  id: string;
  kind: string;
  operator_name: string | null;
  opid: string | null;
  case_or_report_id: string | null;
  record_type: string | null;
  system_type: string | null;
  state: string | null;
  region: string | null;
  event_date: string | null;
  title: string | null;
  note: string;
  source_url: string | null;
}

export async function POST(request: Request) {
  return withErrors("api/admin/approve", async () => {
    const denied = adminGuard(request);
    if (denied) return denied;
    const unavailable = requireDatabase();
    if (unavailable) return unavailable;

    const body = asRecord(await readJson(request));
    if (!body) return json({ error: "Expected a JSON body." }, 400);

    const id = asString(body.id);
    const action = asString(body.action);
    const promote = body.promote === true;
    const reviewerNote = asString(body.reviewer_note).slice(0, 2000) || null;
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "A submission id is required." }, 400);
    if (action !== "approve" && action !== "reject") return json({ error: "Action must be approve or reject." }, 400);

    const existing = await query<SubmissionRow>(
      `SELECT id::text, kind, operator_name, opid, case_or_report_id, record_type, system_type,
              state, region, event_date::text, title, note, source_url
       FROM submissions WHERE id = $1`,
      [id],
    );
    const submission = existing[0];
    if (!submission) return json({ error: "Submission not found." }, 404);

    let promoted = false;
    if (action === "approve" && promote) {
      if (!submission.case_or_report_id || !submission.operator_name || !submission.opid || !submission.record_type || !isRecordType(submission.record_type)) {
        return json(
          { error: "Promotion needs an OpID, operator name, case or report id, and record type of enforcement or incident." },
          400,
        );
      }
      const record: PhmsaRecord = {
        opid: submission.opid,
        operator_name: submission.operator_name,
        system_type: submission.system_type,
        pipeline_type_raw: null,
        state: submission.state,
        region: submission.region,
        record_type: submission.record_type,
        case_or_report_id: submission.case_or_report_id,
        case_type: submission.kind === "missed_filing" ? "Submitted filing" : null,
        how_discovered: null,
        date: submission.event_date,
        closed_date: null,
        latest_order_type: null,
        latest_order_date: null,
        title: submission.title || `${submission.operator_name} (${submission.case_or_report_id})`,
        summary: submission.note,
        violation_categories: [],
        cfr_sections: [],
        notice_actions: null,
        cause: null,
        subcause: null,
        commodity: null,
        city: null,
        facility_name: null,
        proposed_penalty: null,
        assessed_penalty: null,
        collected_penalty: null,
        status: "Submitted",
        source_url: submission.source_url,
        source_page: submission.source_url,
        data_as_of: new Date().toISOString().slice(0, 10),
        fatalities: null,
        injuries: null,
        property_damage: null,
      };
      await promoteEntry(record);
      promoted = true;
    }

    const status = action === "approve" ? "approved" : "rejected";
    const updated = await query(
      `UPDATE submissions
       SET status = $2, reviewer_note = $3, reviewed_at = now()
       WHERE id = $1
       RETURNING id::text, status, reviewed_at`,
      [id, status, reviewerNote],
    );

    if (promoted) refreshPublicData();
    return json({ ok: true, promoted, submission: updated[0] ?? null });
  });
}
