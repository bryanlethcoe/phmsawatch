import { NextResponse } from "next/server";
import { asRecord, asString, json, readJson, withErrors } from "@/lib/api";
import { databaseConfigured, query } from "@/lib/db";

export async function POST(request: Request) {
  return withErrors("api/pageview", async () => {
    const body = asRecord(await readJson(request));
    const path = asString(body?.path);
    if (!path.startsWith("/") || path.startsWith("//") || path.includes("://") || path.length > 500) {
      return json({ error: "Invalid path." }, 400);
    }
    if (!databaseConfigured()) return new NextResponse(null, { status: 204 });
    await query(`INSERT INTO pageviews (path) VALUES ($1)`, [path]);
    return new NextResponse(null, { status: 204 });
  });
}
