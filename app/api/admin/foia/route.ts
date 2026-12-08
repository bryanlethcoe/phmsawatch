import { adminGuard, json, requireDatabase, withErrors } from "@/lib/api";
import { seedFoiaInventory } from "@/lib/foia-read";
import { refreshPublicData } from "@/lib/public-cache";

export async function POST(request: Request) {
  return withErrors("api/admin/foia", async () => {
    const denied = adminGuard(request);
    if (denied) return denied;
    const unavailable = requireDatabase();
    if (unavailable) return unavailable;
    const result = await seedFoiaInventory();
    refreshPublicData();
    return json({ ok: true, documents: result.documents, links: result.links });
  });
}
