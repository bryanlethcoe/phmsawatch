import { nameSearchKey } from "@/lib/name-search";

export interface OperatorNameStat {
  opid: string;
  name: string;
  filings: number;
  latest: string | null;
}

export interface OperatorStateStat {
  opid: string;
  state: string;
  filings: number;
}

export interface OperatorIndexOperator {
  opid: string;
  /** Most common filed name. A tie uses the name on the latest filing. */
  name: string;
  /** Other filed names for this OpID. Used for matching, not shown as separate rows. */
  aliases: string[];
  state: string | null;
  family: string | null;
  familySlug: string | null;
}

export interface OperatorIndexFamily {
  slug: string;
  name: string;
}

export interface OperatorIndex {
  operators: OperatorIndexOperator[];
  families: OperatorIndexFamily[];
}

export interface OperatorSuggestion {
  kind: "operator" | "family";
  id: string;
  /** Visible name, such as "Sunoco Pipeline L.P. - Energy Transfer family". */
  label: string;
  /** State and OpID, or the family description. */
  detail: string;
  opid: string;
  company: string;
}

const SUGGESTION_LIMIT = 8;

export function buildOperatorIndex(
  names: OperatorNameStat[],
  states: OperatorStateStat[],
  families: { slug: string; display_name: string; members: { opid: string; excluded?: boolean }[] }[],
): OperatorIndex {
  const byOpid = new Map<string, OperatorNameStat[]>();
  for (const row of names) {
    const name = row.name.replace(/\s+/g, " ").trim();
    if (!row.opid || !name || row.filings <= 0) continue;
    const list = byOpid.get(row.opid) ?? [];
    list.push({ ...row, name });
    byOpid.set(row.opid, list);
  }
  const stateByOpid = new Map<string, string>();
  const stateRank = new Map<string, { filings: number; state: string }>();
  for (const row of states) {
    const state = row.state.trim();
    if (!row.opid || !state || row.filings <= 0) continue;
    const current = stateRank.get(row.opid);
    if (!current || row.filings > current.filings || (row.filings === current.filings && state.localeCompare(current.state) < 0)) {
      stateRank.set(row.opid, { filings: row.filings, state });
    }
  }
  for (const [opid, rank] of stateRank) stateByOpid.set(opid, rank.state);

  const familyByOpid = new Map<string, { name: string; slug: string }>();
  const familyList: OperatorIndexFamily[] = [];
  for (const family of families) {
    const active = family.members.some((member) => !member.excluded);
    if (!active) continue;
    familyList.push({ slug: family.slug, name: family.display_name });
    for (const member of family.members) {
      if (member.excluded || familyByOpid.has(member.opid)) continue;
      familyByOpid.set(member.opid, { name: family.display_name, slug: family.slug });
    }
  }

  const operators: OperatorIndexOperator[] = [];
  for (const [opid, variants] of byOpid) {
    const ranked = [...variants].sort(
      (a, b) => b.filings - a.filings || compareLatest(b.latest, a.latest) || a.name.localeCompare(b.name),
    );
    const display = ranked[0];
    if (!display) continue;
    const family = familyByOpid.get(opid);
    operators.push({
      opid,
      name: display.name,
      aliases: ranked.slice(1).map((row) => row.name),
      state: stateByOpid.get(opid) ?? null,
      family: family?.name ?? null,
      familySlug: family?.slug ?? null,
    });
  }
  operators.sort((a, b) => a.name.localeCompare(b.name) || a.opid.localeCompare(b.opid));
  familyList.sort((a, b) => a.name.localeCompare(b.name));
  return { operators, families: familyList };
}

function compareLatest(a: string | null, b: string | null): number {
  return (a ?? "").localeCompare(b ?? "");
}

export function operatorSuggestionLabel(operator: OperatorIndexOperator): string {
  return operator.family ? `${operator.name} - ${operator.family} family` : operator.name;
}

export function operatorSuggestionDetail(operator: OperatorIndexOperator): string {
  const parts = [];
  if (operator.state) parts.push(operator.state);
  parts.push(`OpID ${operator.opid}`);
  return parts.join(" · ");
}

export function findOperator(index: OperatorIndex, opid: string): OperatorIndexOperator | null {
  return index.operators.find((operator) => operator.opid === opid) ?? null;
}

export function findFamily(index: OperatorIndex, slug: string): OperatorIndexFamily | null {
  return index.families.find((family) => family.slug === slug) ?? null;
}

/**
 * Match operators by any filed name, and company families by display name.
 * One row per OpID. The displayed name is the most common filing name.
 */
export function searchOperatorIndex(index: OperatorIndex, query: string, limit = SUGGESTION_LIMIT): OperatorSuggestion[] {
  const trimmed = query.trim();
  const queryKey = nameSearchKey(trimmed);
  const digits = /^\d{1,6}$/.test(trimmed) ? trimmed : "";
  if (!queryKey && !digits) return [];

  const ranked: { score: number; label: string; suggestion: OperatorSuggestion }[] = [];
  for (const family of index.families) {
    const score = scoreText(queryKey, family.name);
    if (score <= 0) continue;
    ranked.push({
      score: score + 5,
      label: family.name,
      suggestion: {
        kind: "family",
        id: `family:${family.slug}`,
        label: family.name,
        detail: "Operators sharing PHMSA safety programs",
        opid: "",
        company: family.slug,
      },
    });
  }
  for (const operator of index.operators) {
    let score = scoreText(queryKey, operator.name);
    for (const alias of operator.aliases) score = Math.max(score, scoreText(queryKey, alias) - 10);
    if (digits && operator.opid.startsWith(digits)) score = Math.max(score, digits === operator.opid ? 90 : 70);
    if (score <= 0) continue;
    ranked.push({
      score,
      label: operator.name,
      suggestion: {
        kind: "operator",
        id: `operator:${operator.opid}`,
        label: operatorSuggestionLabel(operator),
        detail: operatorSuggestionDetail(operator),
        opid: operator.opid,
        company: "",
      },
    });
  }
  ranked.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label) || a.suggestion.id.localeCompare(b.suggestion.id));
  return ranked.slice(0, limit).map((row) => row.suggestion);
}

function scoreText(queryKey: string, value: string): number {
  if (!queryKey) return 0;
  const key = nameSearchKey(value);
  if (!key) return 0;
  if (key === queryKey) return 100;
  if (key.startsWith(queryKey)) return 80;
  if (key.includes(queryKey)) return 50;
  return 0;
}
