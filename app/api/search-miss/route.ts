import { asRecord, asString, json, readJson, requireDatabase, withErrors } from "@/lib/api";
import { listFamilies } from "@/lib/company-read";
import { query } from "@/lib/db";
import { anyNameSearchMatch, normalizedNameHitSkipsMissLog } from "@/lib/name-search";

export async function POST(request: Request) {
  return withErrors("api/search-miss", async () => {
    const body = asRecord(await readJson(request));
    if (!body) return json({ error: "Expected a JSON body." }, 400);
    const queryText = asString(body.query).slice(0, 500);
    const filters = asRecord(body.filters) ?? {};
    const compact = {
      q: asString(filters.q).slice(0, 200),
      recordType: asString(filters.recordType).slice(0, 40),
      systemType: asString(filters.systemType).slice(0, 80),
      cfr: asString(filters.cfr).slice(0, 80),
      location: asString(filters.location).slice(0, 40),
      year: asString(filters.year).slice(0, 4),
    };
    const active = Boolean(
      queryText ||
        compact.q ||
        (compact.recordType && compact.recordType !== "all") ||
        compact.systemType ||
        compact.cfr ||
        compact.location ||
        compact.year,
    );
    if (!active) return json({ error: "Nothing to log." }, 400);

    const unavailable = requireDatabase();
    if (unavailable) return json({ ok: true, logged: false }, 200);

    const searched = queryText || compact.q;
    const loggedFilters = {
      ...compact,
      company: asString(filters.company).slice(0, 80),
      linked: filters.linked === true || asString(filters.linked) === "1",
    };
    if (normalizedNameHitSkipsMissLog(searched, loggedFilters, true)) {
      const families = await listFamilies().catch(() => []);
      const companyHit = families.some((family) =>
        anyNameSearchMatch([family.display_name, family.slug, ...family.members.map((member) => member.name)], searched),
      );
      if (companyHit) return json({ ok: true, logged: false }, 200);
    }

    await query(`INSERT INTO zero_result_searches (query, filters) VALUES ($1, $2::jsonb)`, [
      searched,
      JSON.stringify(compact),
    ]);
    return json({ ok: true, logged: true }, 201);
  });
}
