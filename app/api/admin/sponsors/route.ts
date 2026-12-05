import { adminGuard, asRecord, asString, json, readJson, requireDatabase, withErrors } from "@/lib/api";
import { query } from "@/lib/db";
import { refreshPublicData } from "@/lib/public-cache";
import { isHttpUrl } from "@/lib/format";

const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  return withErrors("api/admin/sponsors", async () => {
    const denied = adminGuard(request);
    if (denied) return denied;
    const unavailable = requireDatabase();
    if (unavailable) return unavailable;

    const weeks = await query(
      `SELECT id::text, sponsor_slug, sponsor_name, tagline, target_url,
              week_start::text, week_end::text, active, created_at, updated_at
       FROM sponsor_weeks
       ORDER BY week_start DESC`,
    );
    const inquiries = await query(
      `SELECT id::text, name, email, company, website, message, created_at
       FROM sponsor_inquiries
       ORDER BY created_at DESC
       LIMIT 100`,
    );
    return json({ weeks, inquiries });
  });
}

export async function POST(request: Request) {
  return withErrors("api/admin/sponsors", async () => {
    const denied = adminGuard(request);
    if (denied) return denied;
    const unavailable = requireDatabase();
    if (unavailable) return unavailable;

    const body = asRecord(await readJson(request));
    if (!body) return json({ error: "Expected a JSON body." }, 400);

    const id = asString(body.id);
    const slug = asString(body.sponsor_slug).toLowerCase();
    const name = asString(body.sponsor_name).slice(0, 200);
    const tagline = asString(body.tagline).slice(0, 240) || null;
    const target = asString(body.target_url).slice(0, 500);
    const weekStart = asString(body.week_start);
    const weekEnd = asString(body.week_end);
    const active = body.active === undefined ? true : Boolean(body.active);

    if (!SLUG.test(slug)) return json({ error: "Sponsor slug must be lowercase letters, numbers, and hyphens." }, 400);
    if (!name) return json({ error: "Sponsor name is required." }, 400);
    if (!isHttpUrl(target)) return json({ error: "Target URL must start with http:// or https://." }, 400);
    if (!DAY.test(weekStart)) return json({ error: "week_start must be YYYY-MM-DD." }, 400);
    if (weekEnd && !DAY.test(weekEnd)) return json({ error: "week_end must be YYYY-MM-DD." }, 400);
    if (weekEnd && weekEnd < weekStart) return json({ error: "week_end cannot be before week_start." }, 400);

    if (id) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Invalid sponsor week id." }, 400);
      const rows = await query(
        `UPDATE sponsor_weeks
         SET sponsor_slug = $2, sponsor_name = $3, tagline = $4, target_url = $5,
             week_start = $6, week_end = $7, active = $8, updated_at = now()
         WHERE id = $1
         RETURNING id::text, sponsor_slug, sponsor_name, tagline, target_url, week_start::text, week_end::text, active`,
        [id, slug, name, tagline, target, weekStart, weekEnd || null, active],
      );
      if (!rows[0]) return json({ error: "Sponsor week not found." }, 404);
      refreshPublicData();
      return json({ ok: true, week: rows[0] });
    }

    const rows = await query(
      `INSERT INTO sponsor_weeks (sponsor_slug, sponsor_name, tagline, target_url, week_start, week_end, active)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id::text, sponsor_slug, sponsor_name, tagline, target_url, week_start::text, week_end::text, active`,
      [slug, name, tagline, target, weekStart, weekEnd || null, active],
    );
    refreshPublicData();
    return json({ ok: true, week: rows[0] }, 201);
  });
}
