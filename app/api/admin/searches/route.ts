import { adminGuard, json, requireDatabase, withErrors } from "@/lib/api";
import { query } from "@/lib/db";

export async function GET(request: Request) {
  return withErrors("api/admin/searches", async () => {
    const denied = adminGuard(request);
    if (denied) return denied;
    const unavailable = requireDatabase();
    if (unavailable) return unavailable;

    const searches = await query(
      `SELECT query, filters, count(*)::int AS count, max(created_at) AS last_seen
       FROM zero_result_searches
       GROUP BY query, filters
       ORDER BY count DESC, last_seen DESC
       LIMIT 50`,
    );
    return json({ searches });
  });
}
