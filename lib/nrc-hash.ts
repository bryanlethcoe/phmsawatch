import { createHash } from "node:crypto";
import type { NrcReport } from "@/lib/types";

/** Stable hash of a notification. data_as_of is excluded so a new workbook timestamp does not rewrite unchanged rows. */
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
