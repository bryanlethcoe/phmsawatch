import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { databaseConfigured, logError } from "@/lib/db";

export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: { "cache-control": "no-store" } });
}

export function adminGuard(request: Request): NextResponse | null {
  const token = process.env.ADMIN_TOKEN;
  if (!token) {
    return json({ error: "ADMIN_TOKEN is not configured" }, 503);
  }
  const header = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${token}`;
  const actualBuffer = Buffer.from(header);
  const expectedBuffer = Buffer.from(expected);
  if (actualBuffer.length !== expectedBuffer.length || !timingSafeEqual(actualBuffer, expectedBuffer)) {
    return json({ error: "Unauthorized" }, 401);
  }
  return null;
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function withErrors(source: string, handler: () => Promise<Response>): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    await logError(source, error);
    return json({ error: "Internal server error" }, 500);
  }
}

export function databaseUnavailable(): NextResponse {
  return json({ error: "Database is not configured" }, 503);
}

export function requireDatabase(): NextResponse | null {
  if (!databaseConfigured()) return databaseUnavailable();
  return null;
}
