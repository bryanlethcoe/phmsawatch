import { adminGuard, json, requireDatabase, withErrors } from "@/lib/api";
import { getAdminStats } from "@/lib/data";

export async function GET(request: Request) {
  return withErrors("api/admin/stats", async () => {
    const denied = adminGuard(request);
    if (denied) return denied;
    const unavailable = requireDatabase();
    if (unavailable) return unavailable;
    return json(await getAdminStats());
  });
}
