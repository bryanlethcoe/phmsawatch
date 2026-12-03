import { asRecord, asString, json, readJson, requireDatabase, withErrors } from "@/lib/api";
import { query } from "@/lib/db";
import { basicEmailError, normalizeEmail } from "@/lib/email-address";
import { isHttpUrl } from "@/lib/format";
import { isSystemType } from "@/lib/records";

const KINDS = new Set(["missed_filing", "correction", "context"]);

export async function POST(request: Request) {
  return withErrors("api/submissions", async () => {
    const body = asRecord(await readJson(request));
    if (!body) return json({ error: "Expected a JSON body." }, 400);
    if (asString(body.fax)) return json({ ok: true, status: "pending" }, 201);

    const kind = asString(body.kind);
    if (!KINDS.has(kind)) return json({ error: "Choose a missed filing, correction, or context note." }, 400);

    const note = asString(body.note).slice(0, 8000);
    if (note.length < 10) return json({ error: "Add a note of at least 10 characters." }, 400);

    const emailRaw = asString(body.submitter_email);
    const email = emailRaw ? normalizeEmail(emailRaw) : null;
    if (email && basicEmailError(email)) return json({ error: "Enter a valid email address." }, 400);

    const sourceUrl = asString(body.source_url).slice(0, 500);
    if (sourceUrl && !isHttpUrl(sourceUrl)) return json({ error: "Source URL must start with http:// or https://." }, 400);

    const recordType = asString(body.record_type);
    if (recordType && recordType !== "enforcement" && recordType !== "incident") {
      return json({ error: "Record type must be enforcement or incident." }, 400);
    }

    const systemType = asString(body.system_type);
    if (systemType && !isSystemType(systemType)) return json({ error: "Unknown system type." }, 400);

    const eventDate = asString(body.event_date);
    if (eventDate && !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) return json({ error: "Date must be YYYY-MM-DD." }, 400);

    const unavailable = requireDatabase();
    if (unavailable) return unavailable;

    const rows = await query<{ id: string }>(
      `INSERT INTO submissions (
         kind, submitter_name, submitter_email, operator_name, opid, case_or_report_id,
         record_type, system_type, state, event_date, title, note, source_url
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       RETURNING id::text`,
      [
        kind,
        asString(body.submitter_name).slice(0, 200) || null,
        email,
        asString(body.operator_name).slice(0, 300) || null,
        asString(body.opid).slice(0, 20) || null,
        asString(body.case_or_report_id).slice(0, 80) || null,
        recordType || null,
        systemType || null,
        asString(body.state).slice(0, 40) || null,
        eventDate || null,
        asString(body.title).slice(0, 300) || null,
        note,
        sourceUrl || null,
      ],
    );

    return json({ ok: true, id: rows[0]?.id, status: "pending" }, 201);
  });
}
