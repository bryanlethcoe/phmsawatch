import { readFileSync } from "node:fs";
import path from "node:path";
import { normalizeSeed } from "@/lib/records";
import type { PhmsaRecord, SeedFile, SeedMeta } from "@/lib/types";

let cached: { meta: SeedMeta; records: PhmsaRecord[] } | null = null;

export function loadSeed(): { meta: SeedMeta; records: PhmsaRecord[] } {
  if (cached) return cached;
  const filePath = path.join(process.cwd(), "data", "seed-data.json");
  const parsed = JSON.parse(readFileSync(filePath, "utf8")) as SeedFile;
  cached = normalizeSeed(parsed);
  return cached;
}
