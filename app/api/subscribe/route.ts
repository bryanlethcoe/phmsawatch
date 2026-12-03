import { asRecord, asString, json, readJson, requireDatabase, withErrors } from "@/lib/api";
import { query } from "@/lib/db";
import { normalizeEmail, subscriberEmailError } from "@/lib/email-address";
import { addSubscriberToResend } from "@/lib/resend";

export async function POST(request: Request) {
  return withErrors("api/subscribe", async () => {
    const body = asRecord(await readJson(request));
    if (!body) return json({ error: "Expected a JSON body." }, 400);
    if (asString(body.company_url)) return json({ ok: true, already: false }, 200);

    const email = normalizeEmail(asString(body.email));
    const problem = subscriberEmailError(email);
    if (problem) return json({ error: problem }, 400);

    const unavailable = requireDatabase();
    if (unavailable) return unavailable;

    const inserted = await query<{ id: string }>(
      `INSERT INTO signups (email) VALUES ($1) ON CONFLICT (email) DO NOTHING RETURNING id::text`,
      [email],
    );
    const already = inserted.length === 0;
    const sync = await addSubscriberToResend(email);
    if (sync.synced) {
      await query(
        `UPDATE signups
         SET resend_contact_id = COALESCE($2, resend_contact_id),
             resend_synced_at = now()
         WHERE email = $1`,
        [email, sync.contactId ?? null],
      );
    }

    return json({ ok: true, already, synced: sync.synced }, 200);
  });
}
