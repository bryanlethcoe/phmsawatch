import { adminGuard, asRecord, json, readJson, requireDatabase, withErrors } from "@/lib/api";
import { foiaReviewQueue } from "@/lib/foia-apply";
import { seedFoiaInventory } from "@/lib/foia-read";
import { runFoiaCrawl } from "@/lib/foia-refresh";
import { refreshPublicData } from "@/lib/public-cache";

export async function GET(request: Request) {
  return withErrors("api/admin/foia", async () => {
    const denied = adminGuard(request);
    if (denied) return denied;
    const unavailable = requireDatabase();
    if (unavailable) return unavailable;
    return json({ queue: await foiaReviewQueue() });
  });
}

export async function POST(request: Request) {
  return withErrors("api/admin/foia", async () => {
    const denied = adminGuard(request);
    if (denied) return denied;
    const unavailable = requireDatabase();
    if (unavailable) return unavailable;
    const body = asRecord(await readJson(request));
    if (body?.action === "crawl") {
      const result = await runFoiaCrawl();
      return json({ ok: true, ...result });
    }
    const result = await seedFoiaInventory();
    refreshPublicData();
    return json({ ok: true, documents: result.documents, links: result.links });
  });
}
