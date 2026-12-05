import { adminGuard, asRecord, json, readJson, requireDatabase, withErrors } from "@/lib/api";
import { parseDojCase, replaceDojCases } from "@/lib/doj";
import { refreshPublicData } from "@/lib/public-cache";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Replace the DOJ case table. Bearer ADMIN_TOKEN.
 * Body: { "data_as_of": "2026-12-02", "cases": [ { id, case_numbers, cpfs, civil_penalty, closed_date, region, operators, source_url } ] }
 * The post replaces every stored DOJ row. It does not change enforcement entries.
 */
export async function POST(request: Request) {
  return withErrors("api/admin/doj", async () => {
    const denied = adminGuard(request);
    if (denied) return denied;
    const unavailable = requireDatabase();
    if (unavailable) return unavailable;
    const body = asRecord(await readJson(request));
    if (!body || !Array.isArray(body.cases)) return json({ error: "Expected { cases: DojCase[] }." }, 400);
    if (body.cases.length === 0) return json({ error: "cases must contain at least one DOJ case." }, 400);
    if (body.cases.length > 100) return json({ error: "At most 100 DOJ cases per request." }, 400);
    const cases = [];
    for (const [index, entry] of body.cases.entries()) {
      const parsed = parseDojCase(entry);
      if (!parsed) return json({ error: `Case ${index} needs an id and at least one CPF.` }, 400);
      cases.push(parsed);
    }
    const dataAsOf = typeof body.data_as_of === "string" ? body.data_as_of : null;
    const result = await replaceDojCases(cases, dataAsOf);
    refreshPublicData();
    return json({ ok: true, upserted: result.upserted });
  });
}
