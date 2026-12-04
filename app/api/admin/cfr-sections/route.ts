import { adminGuard, asRecord, json, readJson, requireDatabase, withErrors } from "@/lib/api";
import { rewriteStoredCfrSections } from "@/lib/cfr-store";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Normalize stored 49 CFR citations. Bearer ADMIN_TOKEN.
 * Body `{}` rewrites entries.cfr_sections. `{ "dry_run": true }` only reports counts.
 * Cases are not deleted. The same case keeps one copy of each section.
 * A second apply changes nothing. An apply clears the trends cache.
 */
export async function POST(request: Request) {
  return withErrors("api/admin/cfr-sections", async () => {
    const denied = adminGuard(request);
    if (denied) return denied;
    const unavailable = requireDatabase();
    if (unavailable) return unavailable;
    const body = asRecord(await readJson(request));
    if (body && "dry_run" in body && typeof body.dry_run !== "boolean") {
      return json({ error: "dry_run must be a boolean." }, 400);
    }
    const report = await rewriteStoredCfrSections(body?.dry_run === true);
    return json(report);
  });
}
