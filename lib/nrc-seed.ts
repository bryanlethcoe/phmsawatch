import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { NrcReport } from "@/lib/types";

export interface NrcSeedFile {
  meta: {
    generated?: string;
    source?: string;
    source_page?: string;
    year?: number | null;
    scanned?: number;
    drills?: number;
    qualified?: number;
    note?: string;
  };
  records: NrcReport[];
}

let cached: NrcSeedFile | null = null;

/** Bundled CY26 oil-and-gas extract. Used when nrc_reports is empty, including on preview. */
export function loadNrcSeed(): NrcSeedFile {
  if (cached) return cached;
  const filePath = path.join(process.cwd(), "data", "nrc-cy26.json");
  if (!existsSync(filePath)) {
    cached = { meta: {}, records: [] };
    return cached;
  }
  cached = JSON.parse(readFileSync(filePath, "utf8")) as NrcSeedFile;
  return cached;
}
