import { adminGuard, json, requireDatabase, withErrors } from "@/lib/api";
import { query } from "@/lib/db";

export async function GET(request: Request) {
  return withErrors("api/admin/queue", async () => {
    const denied = adminGuard(request);
    if (denied) return denied;
    const unavailable = requireDatabase();
    if (unavailable) return unavailable;

    const status = new URL(request.url).searchParams.get("status") ?? "pending";
    if (!["pending", "approved", "rejected", "all"].includes(status)) {
      return json({ error: "Status must be pending, approved, rejected, or all." }, 400);
    }

    const submissions =
      status === "all"
        ? await query(`SELECT * FROM submissions ORDER BY created_at DESC LIMIT 200`)
        : await query(`SELECT * FROM submissions WHERE status = $1 ORDER BY created_at DESC LIMIT 200`, [status]);

    return json({ submissions });
  });
}
