import { adminGuard, json, requireDatabase, withErrors } from "@/lib/api";
import { seedFromFile } from "@/lib/db";
import { refreshPublicData } from "@/lib/public-cache";

export async function POST(request: Request) {
  return withErrors("api/admin/seed", async () => {
    const denied = adminGuard(request);
    if (denied) return denied;
    const unavailable = requireDatabase();
    if (unavailable) return unavailable;
    const result = await seedFromFile();
    refreshPublicData();
    return json({ ok: true, upserted: result.upserted, source: "data/seed-data.json" });
  });
}
