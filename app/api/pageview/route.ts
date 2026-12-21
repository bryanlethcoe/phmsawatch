import { NextResponse } from "next/server";
import { asRecord, asString, json, readJson, withErrors } from "@/lib/api";
import { databaseConfigured, ensureSchemaOnce, query } from "@/lib/db";
import {
  isBotUserAgent,
  isUndefinedColumn,
  normalizeCity,
  normalizeCountry,
  normalizeReferrer,
  normalizeRegion,
  trimUserAgent,
} from "@/lib/pageview";

export async function POST(request: Request) {
  return withErrors("api/pageview", async () => {
    const body = asRecord(await readJson(request));
    const path = asString(body?.path);
    if (!path.startsWith("/") || path.startsWith("//") || path.includes("://") || path.length > 500) {
      return json({ error: "Invalid path." }, 400);
    }
    if (!databaseConfigured()) return new NextResponse(null, { status: 204 });

    const userAgent = trimUserAgent(request.headers.get("user-agent"));
    const country = normalizeCountry(request.headers.get("x-vercel-ip-country"));
    const region = normalizeRegion(request.headers.get("x-vercel-ip-country-region"));
    const city = normalizeCity(request.headers.get("x-vercel-ip-city"));
    const referrer = normalizeReferrer(
      typeof body?.referrer === "string" ? body.referrer : null,
      request.headers.get("referer"),
      request.headers.get("x-forwarded-host") ?? request.headers.get("host"),
    );
    const isBot = isBotUserAgent(userAgent);

    try {
      await ensureSchemaOnce();
    } catch {
      // Insert still runs. A missing attribution column falls back to path-only.
    }

    try {
      await query(
        `INSERT INTO pageviews (path, country, region, city, referrer, user_agent, is_bot)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [path, country, region, city, referrer, userAgent, isBot],
      );
    } catch (error) {
      if (!isUndefinedColumn(error)) throw error;
      await query(`INSERT INTO pageviews (path) VALUES ($1)`, [path]);
    }
    return new NextResponse(null, { status: 204 });
  });
}
