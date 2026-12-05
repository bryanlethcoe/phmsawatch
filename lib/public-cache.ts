import { revalidatePath, revalidateTag, unstable_cache } from "next/cache";
import type { SearchFilters } from "@/lib/types";

/** Shared tag for public Neon reads. Admin writes drop it. */
export const PUBLIC_DATA_TAG = "phmsa-public";

/** Trends snapshot tag. Kept separate so an older caller can still name it. */
export const TRENDS_TAG = "trends";

/** Public pages can be a day behind an import. The import clears the tag. */
export const PUBLIC_REVALIDATE_SECONDS = 60 * 60 * 24;

/**
 * Read through the Next data cache. A miss runs `load` against Neon once,
 * then serves that result until the window ends or `refreshPublicData` runs.
 * Outside the Next server runtime the loader runs directly so tests stay plain.
 */
export async function remember<T>(key: string[], load: () => Promise<T>): Promise<T> {
  if (!process.env.NEXT_RUNTIME) return load();
  return unstable_cache(load, key, {
    revalidate: PUBLIC_REVALIDATE_SECONDS,
    tags: [PUBLIC_DATA_TAG],
  })();
}

/** Stable key for a browse filter. Page number is appended by the caller. */
export function filterCacheKey(filters: SearchFilters): string {
  return [
    filters.recordType,
    filters.systemType,
    filters.year,
    filters.location,
    filters.company,
    filters.linked ? "1" : "0",
    filters.cfr,
    filters.q,
  ].join("\u001f");
}

/**
 * Drop cached public reads and the trends snapshot, and refresh ISR pages.
 * Call this after an import, a company rebuild, a DOJ replace, or a citation rewrite.
 */
export function refreshPublicData(): void {
  revalidateTag(PUBLIC_DATA_TAG, "max");
  revalidateTag(TRENDS_TAG, "max");
  revalidatePath("/", "layout");
}
