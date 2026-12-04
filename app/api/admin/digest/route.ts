import { adminGuard, json, withErrors } from "@/lib/api";
import { getActiveSponsor, getDigestRecords } from "@/lib/data";
import { buildWeeklyDigest, selectDigestPicks, selectNrcDigestPicks } from "@/lib/newsletter-template";
import { recentNrc } from "@/lib/nrc-read";
import { siteUrl } from "@/lib/site";

export async function GET(request: Request) {
  return withErrors("api/admin/digest", async () => {
    const denied = adminGuard(request);
    if (denied) return denied;
    const since = new Date();
    since.setUTCDate(since.getUTCDate() - 8);
    const [records, nrc, sponsor] = await Promise.all([
      getDigestRecords(),
      recentNrc(since.toISOString().slice(0, 10), 5),
      getActiveSponsor(),
    ]);
    const digest = buildWeeklyDigest({
      picks: selectDigestPicks(records, siteUrl),
      nrcPicks: selectNrcDigestPicks(nrc, siteUrl),
      sponsor: sponsor ? { name: sponsor.sponsor_name, slug: sponsor.sponsor_slug } : null,
      siteUrl,
    });
    return json(digest);
  });
}
