import { adminGuard, json, withErrors } from "@/lib/api";
import { getActiveSponsor, getDigestRecords } from "@/lib/data";
import { buildWeeklyDigest, selectDigestPicks } from "@/lib/newsletter-template";
import { siteUrl } from "@/lib/site";

export async function GET(request: Request) {
  return withErrors("api/admin/digest", async () => {
    const denied = adminGuard(request);
    if (denied) return denied;
    const records = await getDigestRecords();
    const sponsor = await getActiveSponsor();
    const digest = buildWeeklyDigest({
      picks: selectDigestPicks(records, siteUrl),
      sponsor: sponsor ? { name: sponsor.sponsor_name, slug: sponsor.sponsor_slug } : null,
      siteUrl,
    });
    return json(digest);
  });
}
