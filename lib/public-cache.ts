import { revalidatePath, revalidateTag, unstable_cache } from "next/cache";
import type { SearchFilters } from "@/lib/types";

/** Shared tag for public Neon reads. Admin writes drop it. */
export const PUBLIC_DATA_TAG = "phmsa-public";

/** Trends snapshot tag. Kept separate so an older caller can still name it. */
export const TRENDS_TAG = "trends";

/**
 * Public pages can sit for a week (604800 seconds). The page and layout
 * `revalidate` exports must stay that same literal: Next.js rejects an
 * imported value. An import, company rebuild, or citation rewrite calls
 * refreshPublicData and drops the tag immediately. The long window is what
 * keeps a crawler from waking Neon on every daily revisit.
 */
export const PUBLIC_REVALIDATE_SECONDS = 604800;

/** Pages past this are still served. They are not written into the data cache. */
export const PUBLIC_CACHE_PAGE_LIMIT = 30;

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

/**
 * Free-text search and citation text are a new cache entry per string.
 * Crawlers mint those and almost never repeat them, so they are queried live
 * and not stored. Allowlisted filters (type, system, year, place, company) are cached.
 */
export function browseFiltersCacheable(filters: SearchFilters, page = 1): boolean {
  if (page < 1 || page > PUBLIC_CACHE_PAGE_LIMIT) return false;
  if (filters.q.trim() || filters.cfr.trim()) return false;
  return true;
}

/** A filing id shape. Garbage paths 404 without a database read or a cache write. */
export function isStableRecordId(id: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9-]{2,40}$/.test(id);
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
