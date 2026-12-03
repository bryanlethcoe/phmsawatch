import { asRecord, asString, json, readJson, requireDatabase, withErrors } from "@/lib/api";
import { query } from "@/lib/db";
import { basicEmailError, normalizeEmail } from "@/lib/email-address";
import { isHttpUrl } from "@/lib/format";
import { emailSponsorInquiry } from "@/lib/resend";

export async function POST(request: Request) {
  return withErrors("api/sponsor-inquiry", async () => {
    const body = asRecord(await readJson(request));
    if (!body) return json({ error: "Expected a JSON body." }, 400);
    if (asString(body.fax)) return json({ ok: true, emailed: false }, 201);

    const name = asString(body.name).slice(0, 200);
    const email = normalizeEmail(asString(body.email));
    const message = asString(body.message).slice(0, 5000);
    const company = asString(body.company).slice(0, 200);
    const website = asString(body.website).slice(0, 500);

    if (!name) return json({ error: "Name is required." }, 400);
    const emailError = basicEmailError(email);
    if (emailError) return json({ error: emailError }, 400);
    if (message.length < 10) return json({ error: "Add a message of at least 10 characters." }, 400);
    if (website && !isHttpUrl(website)) return json({ error: "Website must start with http:// or https://." }, 400);

    const unavailable = requireDatabase();
    if (unavailable) return unavailable;

    const rows = await query<{ id: string }>(
      `INSERT INTO sponsor_inquiries (name, email, company, website, message)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id::text`,
      [name, email, company || null, website || null, message],
    );
    const id = rows[0]?.id ?? "";
    const mailed = await emailSponsorInquiry({
      id,
      name,
      email,
      company,
      website,
      message,
    });

    return json({ ok: true, id, emailed: mailed.emailed }, 201);
  });
}
