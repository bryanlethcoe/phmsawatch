import { hasActiveFilters, parseSearchFilters } from "@/lib/records";

/** Visible time on a matching page before the signup card opens. */
export const TIMED_SIGNUP_DELAY_MS = 12_000;

/** How long a dismiss (close, No thanks, Escape) hides the card. */
export const TIMED_SIGNUP_DISMISS_MS = 30 * 24 * 60 * 60 * 1000;

export const TIMED_SIGNUP_SUBSCRIBED_KEY = "phmsa-newsletter-subscribed";
export const TIMED_SIGNUP_DISMISSED_KEY = "phmsa-newsletter-popup-dismissed-until";
export const FREQUENT_SIGNUP_CACHE_KEY = "phmsa-frequent-signup-pages";
export const FREQUENT_SIGNUP_CACHE_MS = 24 * 60 * 60 * 1000;

export type FrequentSignupMatchMode = "frequent" | "high-intent";

export interface FrequentSignupPages {
  source: "logs" | "fallback";
  matchMode: FrequentSignupMatchMode;
  generatedAt: string;
  windowDays: number;
  detailPaths: string[];
  searchPaths: string[];
  queries: string[];
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const EXCLUDED_PREFIXES = ["/newsletter", "/submit", "/sponsor", "/api", "/go"];

export function fallbackFrequentSignupPages(now = new Date()): FrequentSignupPages {
  return {
    source: "fallback",
    matchMode: "high-intent",
    generatedAt: now.toISOString(),
    windowDays: 30,
    detailPaths: [],
    searchPaths: [],
    queries: [],
  };
}

export function isExcludedSignupPath(pathname: string): boolean {
  const path = normalizePathname(pathname);
  return EXCLUDED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

export function normalizePathname(pathname: string): string {
  const trimmed = (pathname || "/").trim() || "/";
  if (trimmed === "/") return "/";
  return trimmed.replace(/\/+$/, "") || "/";
}

export function splitPathAndSearch(pathWithSearch: string): { pathname: string; search: string } {
  const raw = (pathWithSearch || "/").trim() || "/";
  const cut = raw.indexOf("?");
  if (cut === -1) return { pathname: normalizePathname(raw), search: "" };
  return {
    pathname: normalizePathname(raw.slice(0, cut) || "/"),
    search: raw.slice(cut),
  };
}

/**
 * Detail URLs keep year and page in the path (`/operators/123/y/2024`).
 * Roll those variants up to the canonical record, operator, or citation page.
 */
export function canonicalDetailPath(pathname: string): string | null {
  const parts = normalizePathname(pathname).split("/").filter(Boolean);
  if (parts.length < 2) return null;
  const [root, id] = parts;
  if (!id) return null;
  if (root === "records" || root === "nrc" || root === "interpretations" || root === "companies" || root === "cfr") {
    return `/${root}/${id}`;
  }
  if (root === "operators" && /^\d{1,6}$/.test(id)) return `/operators/${id}`;
  return null;
}

export function isHighIntentDetailPath(pathname: string): boolean {
  return canonicalDetailPath(pathname) !== null;
}

function searchParamsFrom(search: string): URLSearchParams {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  return new URLSearchParams(raw);
}

export function hasSearchIntent(pathname: string, search: string): boolean {
  const path = normalizePathname(pathname);
  const params = searchParamsFrom(search);
  if (path === "/") return hasActiveFilters(parseSearchFilters(params));
  if (path === "/operators") {
    const q = (params.get("q") ?? "").trim();
    const company = (params.get("company") ?? "").trim();
    return Boolean(q || company);
  }
  if (path === "/companies") return Boolean((params.get("q") ?? "").trim());
  return false;
}

/** Drop pagination so page 2 of a popular search still matches the daily set. */
export function normalizeSearchPath(pathWithSearch: string): string | null {
  const { pathname, search } = splitPathAndSearch(pathWithSearch);
  if (!hasSearchIntent(pathname, search)) return null;
  const params = searchParamsFrom(search);
  params.delete("page");
  const entries = [...params.entries()]
    .map(([key, value]) => [key, value.trim()] as const)
    .filter(([, value]) => value)
    .sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) return pathname;
  const normalized = new URLSearchParams();
  for (const [key, value] of entries) normalized.set(key, value);
  return `${pathname}?${normalized.toString()}`;
}

export function queryFromSearch(search: string): string {
  return (searchParamsFrom(search).get("q") ?? "").trim().toLowerCase();
}

export function shouldShowTimedSignupPopup(
  pathname: string,
  search: string,
  frequent: FrequentSignupPages,
): boolean {
  if (isExcludedSignupPath(pathname)) return false;
  const path = normalizePathname(pathname);
  const detail = canonicalDetailPath(path);

  if (frequent.matchMode === "high-intent") {
    return Boolean(detail) || hasSearchIntent(path, search);
  }

  if (detail && frequent.detailPaths.includes(detail)) return true;

  const searchPath = normalizeSearchPath(`${path}${search.startsWith("?") || !search ? search : `?${search}`}`);
  if (searchPath && frequent.searchPaths.includes(searchPath)) return true;

  const query = queryFromSearch(search);
  if (query && frequent.queries.includes(query) && hasSearchIntent(path, search)) return true;

  return false;
}

export function nextVisibleElapsedMs(elapsedMs: number, deltaMs: number, visible: boolean): number {
  if (!visible || deltaMs <= 0) return elapsedMs;
  return elapsedMs + deltaMs;
}

export function timedSignupReady(elapsedMs: number, delayMs = TIMED_SIGNUP_DELAY_MS): boolean {
  return elapsedMs >= delayMs;
}

export function newsletterSubscribed(store: StorageLike | null | undefined): boolean {
  if (!store) return false;
  try {
    return store.getItem(TIMED_SIGNUP_SUBSCRIBED_KEY) === "1";
  } catch {
    return false;
  }
}

export function markNewsletterSubscribed(store: StorageLike | null | undefined): void {
  if (!store) return;
  try {
    store.setItem(TIMED_SIGNUP_SUBSCRIBED_KEY, "1");
  } catch {
    /* private mode */
  }
}

export function popupDismissed(store: StorageLike | null | undefined, now = Date.now()): boolean {
  if (!store) return false;
  try {
    const raw = store.getItem(TIMED_SIGNUP_DISMISSED_KEY);
    if (!raw) return false;
    const until = Number(raw);
    return Number.isFinite(until) && until > now;
  } catch {
    return false;
  }
}

export function markPopupDismissed(
  store: StorageLike | null | undefined,
  now = Date.now(),
  durationMs = TIMED_SIGNUP_DISMISS_MS,
): void {
  if (!store) return;
  try {
    store.setItem(TIMED_SIGNUP_DISMISSED_KEY, String(now + durationMs));
  } catch {
    /* private mode */
  }
}

export function popupSuppressed(store: StorageLike | null | undefined, now = Date.now()): boolean {
  return newsletterSubscribed(store) || popupDismissed(store, now);
}

export function readCachedFrequentSignupPages(
  store: StorageLike | null | undefined,
  now = Date.now(),
): FrequentSignupPages | null {
  if (!store) return null;
  try {
    const raw = store.getItem(FREQUENT_SIGNUP_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; pages?: FrequentSignupPages };
    if (!parsed || typeof parsed.savedAt !== "number" || !parsed.pages) return null;
    if (now - parsed.savedAt > FREQUENT_SIGNUP_CACHE_MS) return null;
    if (!isFrequentSignupPages(parsed.pages)) return null;
    return parsed.pages;
  } catch {
    return null;
  }
}

export function writeCachedFrequentSignupPages(
  store: StorageLike | null | undefined,
  pages: FrequentSignupPages,
  now = Date.now(),
): void {
  if (!store) return;
  try {
    store.setItem(FREQUENT_SIGNUP_CACHE_KEY, JSON.stringify({ savedAt: now, pages }));
  } catch {
    /* private mode */
  }
}

export function isFrequentSignupPages(value: unknown): value is FrequentSignupPages {
  if (!value || typeof value !== "object") return false;
  const pages = value as FrequentSignupPages;
  return (
    (pages.source === "logs" || pages.source === "fallback") &&
    (pages.matchMode === "frequent" || pages.matchMode === "high-intent") &&
    typeof pages.generatedAt === "string" &&
    typeof pages.windowDays === "number" &&
    Array.isArray(pages.detailPaths) &&
    Array.isArray(pages.searchPaths) &&
    Array.isArray(pages.queries)
  );
}

export function browserStore(): StorageLike | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
