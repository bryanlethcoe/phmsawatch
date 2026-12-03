import { NextResponse } from "next/server";
import { canQueryDatabase, logError, query } from "@/lib/db";
import { isHttpUrl } from "@/lib/format";

export async function GET(request: Request, context: { params: Promise<{ sponsor: string }> }) {
  const { sponsor } = await context.params;
  const slug = sponsor.toLowerCase();
  const fallback = new URL("/sponsor", new URL(request.url).origin);
  let target: string | null = null;

  if (canQueryDatabase()) {
    try {
      const rows = await query<{ target_url: string }>(
        `SELECT target_url FROM sponsor_weeks
         WHERE sponsor_slug = $1 AND active = true
         ORDER BY week_start DESC
         LIMIT 1`,
        [slug],
      );
      const candidate = rows[0]?.target_url ?? null;
      target = isHttpUrl(candidate) ? candidate : null;
    } catch (error) {
      await logError("go.redirect", error, { slug });
      target = null;
    }
    try {
      const referrer = request.headers.get("referer");
      await query(`INSERT INTO sponsor_clicks (sponsor_slug, target_url, referrer) VALUES ($1, $2, $3)`, [
        slug.slice(0, 80),
        target,
        referrer?.slice(0, 500) ?? null,
      ]);
    } catch (error) {
      await logError("go.click", error, { slug });
    }
  }

  return NextResponse.redirect(target ?? fallback, 302);
}
