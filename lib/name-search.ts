/**
 * Comparable form of an operator or company name.
 * Case, hyphens, spaces, periods, commas, and apostrophes are removed.
 * "&" and the word "and" are the same conjunction, so both drop out.
 * "Mid-Valley", "Mid Valley", and "Midvalley" all become "midvalley".
 */
export function nameSearchKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, " ")
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 0 && token !== "and")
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

/**
 * SQL for {@link nameSearchKey}. `columnSql` must be a trusted column expression.
 * Tokens stay in order, and the word "and" is removed the same way as in JavaScript.
 */
export function sqlNameSearchKey(columnSql: string): string {
  return `(SELECT COALESCE(string_agg(token, '' ORDER BY ord), '')
    FROM regexp_split_to_table(
      regexp_replace(replace(lower(${columnSql}), '&', ' '), '[^a-z0-9]+', ' ', 'g'),
      ' '
    ) WITH ORDINALITY AS name_token(token, ord)
    WHERE token <> '' AND token <> 'and')`;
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
