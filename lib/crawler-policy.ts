/**
 * Query parameters that multiply into a fresh database read.
 * Pagination (`page`) stays crawlable. Search engines can still fetch the
 * canonical pages, section pages, operators, and records.
 */
export const CRAWLER_FILTER_PARAMS = [
  "q",
  "type",
  "system",
  "cfr",
  "loc",
  "year",
  "linked",
  "company",
  "opid",
  "state",
  "from",
  "to",
  "cause",
  "left",
  "right",
] as const;

/** Seconds. Google ignores this. Bing, DuckDuckGo, and other crawlers still honor it. */
export const CRAWL_DELAY_SECONDS = 10;

export function crawlerDisallow(): string[] {
  const filters = CRAWLER_FILTER_PARAMS.flatMap((param) => [`/*?${param}=`, `/*&${param}=`]);
  return ["/api/", ...filters];
}
