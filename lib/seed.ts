import { cachedDataJson } from "@/lib/data-json";
import { normalizeSeed } from "@/lib/records";
import type { PhmsaRecord, SeedFile, SeedMeta } from "@/lib/types";

export const loadSeed = cachedDataJson<SeedFile, { meta: SeedMeta; records: PhmsaRecord[] }>(
  "seed-data.json",
  (parsed) => normalizeSeed(parsed),
);
