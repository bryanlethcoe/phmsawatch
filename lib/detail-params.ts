/**
 * Year and page live in the path (`/y/2024/p/2`), not the query string.
 * Reading `searchParams` opts a page out of ISR. These detail routes are
 * cached for a week, so filters have to be part of the path.
 * `?year=` and `?page=` links redirect onto that path.
 */

export interface DetailVariant {
  year: string;
  page: number;
  npage: number;
}

const YEAR = /^(?:19|20)\d{2}$/;
const COUNT = /^[1-9]\d{0,5}$/;
const MAX_PAGE = 100_000;

export function isOperatorOpid(opid: string): boolean {
  return /^\d{1,6}$/.test(opid);
}

/** Same shape as a company filter slug, including a numeric suffix. */
export function isCompanySlug(slug: string): boolean {
  return slug.length >= 1 && slug.length <= 80 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}

/**
 * A 49 CFR section, slug, or quoted legacy section. Must start with the part
 * number so scanner paths (`wp-login.php`) 404 before a database read.
 */
export function isCfrSectionParam(param: string): boolean {
  return param.length >= 2 && param.length <= 48 && /^["“”'‘’]?[0-9][0-9A-Za-z."“”'‘’(),;\-]*$/.test(param);
}

export function parseDetailVariant(
  extra: readonly string[] | undefined,
  allow: { year?: boolean; page?: boolean; npage?: boolean } = {},
): DetailVariant | null {
  const enabled: Array<"y" | "p" | "n"> = [];
  if (allow.year !== false) enabled.push("y");
  if (allow.page !== false) enabled.push("p");
  if (allow.npage !== false) enabled.push("n");

  const variant: DetailVariant = { year: "", page: 1, npage: 1 };
  const parts = extra ?? [];
  if (parts.length === 0) return variant;
  if (parts.length % 2 !== 0) return null;

  let previous = -1;
  for (let index = 0; index < parts.length; index += 2) {
    const key = parts[index];
    const value = parts[index + 1] ?? "";
    if (key !== "y" && key !== "p" && key !== "n") return null;
    const position = enabled.indexOf(key);
    if (position <= previous) return null;
    previous = position;
    if (key === "y") {
      if (!YEAR.test(value)) return null;
      variant.year = value;
    } else {
      if (!COUNT.test(value)) return null;
      const count = Math.min(Number(value), MAX_PAGE);
      if (key === "p") variant.page = count;
      else variant.npage = count;
    }
  }
  return variant;
}

/** Canonical path. Page 1 is omitted so it shares the unpaged cache entry. */
export function detailPath(base: string, variant: { year?: string; page?: number; npage?: number }): string {
  const segments = [base.replace(/\/$/, "")];
  if (variant.year) segments.push("y", variant.year);
  if (variant.page && variant.page > 1) segments.push("p", String(variant.page));
  if (variant.npage && variant.npage > 1) segments.push("n", String(variant.npage));
  return segments.join("/");
}

/** A non-canonical extra (`/p/1`, a clamped page) redirects here. Null means the path is already canonical. */
export function detailCanonicalPath(
  base: string,
  extra: readonly string[] | undefined,
  variant: DetailVariant,
): string | null {
  const root = base.replace(/\/$/, "");
  const requested = extra && extra.length > 0 ? `${root}/${extra.join("/")}` : root;
  const canonical = detailPath(root, variant);
  return requested === canonical ? null : canonical;
}
