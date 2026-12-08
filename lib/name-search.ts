const nameKeySpec = {
  ampersand: "&",
  tokenGap: "[^a-z0-9]+",
  droppedToken: "and",
} as const;

/**
 * Comparable form of an operator or company name.
 * Case, hyphens, spaces, periods, commas, and apostrophes are removed.
 * "&" and the word "and" are the same conjunction, so both drop out.
 * "Mid-Valley", "Mid Valley", and "Midvalley" all become "midvalley".
 */
export function nameSearchKey(value: string): string {
  return value
    .toLowerCase()
    .split(nameKeySpec.ampersand)
    .join(" ")
    .split(new RegExp(nameKeySpec.tokenGap))
    .filter((token) => token.length > 0 && token !== nameKeySpec.droppedToken)
    .join("");
}

/** True when the query's name key is a non-empty substring of the name's key. */
export function nameSearchMatches(name: string | null | undefined, query: string): boolean {
  const needle = nameSearchKey(query);
  if (!needle) return false;
  return nameSearchKey(name ?? "").includes(needle);
}

export function anyNameSearchMatch(names: Array<string | null | undefined>, query: string): boolean {
  return names.some((name) => nameSearchMatches(name, query));
}

/** SQL for {@link nameSearchKey}. `columnSql` must be a trusted column expression. */
export function sqlNameSearchKey(columnSql: string): string {
  return `(SELECT COALESCE(string_agg(token, '' ORDER BY ord), '')
    FROM regexp_split_to_table(
      regexp_replace(replace(lower(${columnSql}), '${nameKeySpec.ampersand}', ' '), '${nameKeySpec.tokenGap}', ' ', 'g'),
      ' '
    ) WITH ORDINALITY AS name_token(token, ord)
    WHERE token <> '' AND token <> '${nameKeySpec.droppedToken}')`;
}

/** Bound LIKE pattern for a normalized name key, or "" when the query has none. */
export function nameKeyLike(query: string): string {
  const key = nameSearchKey(query);
  return key ? `%${key}%` : "";
}

/** True when `query` is a substring of `haystack` or a normalized match on `name`. */
export function nameQueryHit(name: string | null | undefined, haystack: string, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return false;
  return haystack.toLowerCase().includes(needle) || nameSearchMatches(name, query);
}

export function anyNameQueryHit(names: Array<string | null | undefined>, query: string): boolean {
  return names.some((name) => nameQueryHit(name, name ?? "", query));
}

/** `likePlaceholder` and `keyPlaceholder` are SQL placeholders such as `$2`. Bind the key with {@link nameKeyLike}. */
export function sqlNameMatchClause(columnSql: string, likePlaceholder: string, keyPlaceholder: string): string {
  return `(${columnSql} ILIKE ${likePlaceholder} ESCAPE '!' OR (${keyPlaceholder}::text <> '' AND ${sqlNameSearchKey(columnSql)} LIKE ${keyPlaceholder}))`;
}

/** A name-only search that already matches a name is not a zero-result miss. */
export function normalizedNameHitSkipsMissLog(
  query: string,
  filters: {
    recordType?: string;
    systemType?: string;
    cfr?: string;
    location?: string;
    year?: string;
    company?: string;
    linked?: boolean | string;
  },
  nameHit: boolean,
): boolean {
  if (!nameHit || !nameSearchKey(query)) return false;
  const recordType = filters.recordType ?? "";
  const linked = filters.linked === true || filters.linked === "1" || filters.linked === "true";
  const narrowed = Boolean(
    (recordType && recordType !== "all") || filters.systemType || filters.cfr || filters.location || filters.year || filters.company || linked,
  );
  return !narrowed;
}
