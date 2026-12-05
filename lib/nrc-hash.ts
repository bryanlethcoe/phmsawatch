import { createHash } from "node:crypto";
import { redactNarrative } from "@/lib/redact";
import type { NrcReport } from "@/lib/types";

export const NRC_FREE_TEXT_FIELDS = ["description", "city", "county", "federal_agencies", "location_area"] as const;

export function sealNrcReport(record: NrcReport): NrcReport {
  const sealed: NrcReport = { ...record, content_hash: "" };
  for (const field of NRC_FREE_TEXT_FIELDS) sealed[field] = redactNarrative(record[field]);
  sealed.content_hash = nrcContentHash(sealed);
  return sealed;
}

export function nrcContentHash(record: NrcReport): string {
  const { content_hash: _hash, data_as_of: _asOf, ...rest } = record;
  return createHash("sha256").update(JSON.stringify(sortValue(rest))).digest("hex");
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = sortValue((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}
