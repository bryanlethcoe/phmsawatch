import { cachedDataJson } from "@/lib/data-json";
import { normalizeNrcStructuredRecord } from "@/lib/nrc-text";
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

/** Bundled CY26 oil-and-gas extract. Used when nrc_reports is empty, including on preview. */
export const loadNrcSeed = cachedDataJson<NrcSeedFile>(
  "nrc-cy26.json",
  (parsed) => ({ ...parsed, records: parsed.records.map((record) => normalizeNrcStructuredRecord(record)) }),
  () => ({ meta: {}, records: [] }),
);
