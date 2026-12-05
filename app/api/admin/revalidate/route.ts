import { adminGuard, json, withErrors } from "@/lib/api";
import { refreshPublicData } from "@/lib/public-cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Drop the public data cache. Bearer ADMIN_TOKEN.
 * The Tue/Fri refresh can call this once after it finishes writing.
 * Body is ignored. POST only.
 */
export async function POST(request: Request) {
  return withErrors("api/admin/revalidate", async () => {
    const denied = adminGuard(request);
    if (denied) return denied;
    refreshPublicData();
    return json({ ok: true, revalidated: true });
  });
}
