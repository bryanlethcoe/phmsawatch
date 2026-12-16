import { isPartOnlyCitation, normalizeCfrSection } from "@/lib/cfr";
import { cfrTrendLabel } from "@/lib/ecfr";
import { cfrHref } from "@/lib/records";
import { SYSTEM_TYPES } from "@/lib/types";

/** Short labels for the stacked enforcement chart. Rare or blank types fold into Other. */
export const CASE_TYPE_ORDER = ["NOPV", "CAO", "Warning letter", "NOA", "NOPSO", "Safety order", "Other"] as const;

export type CaseTypeLabel = (typeof CASE_TYPE_ORDER)[number];

export interface YearAmount {
  year: number;
  proposed: number;
  assessed: number;
}

/** Incident-year property damage. Not a penalty series. */
export interface DamageYear {
  year: number;
  amount: number;
  incidents: number;
}

export interface YearStack {
  year: number;
  counts: number[];
}

export interface NamedCount {
  label: string;
  count: number;
  href?: string;
  /** Short eCFR subject for the Trends section chart. Null when this section has no label. */
  summary?: string | null;
}

/** Reported total cost for one cause category. Not a civil penalty. */
export interface NamedAmount {
  label: string;
  amount: number;
}

export interface CompanyPenalty {
  slug: string;
  name: string;
  href: string;
  proposed: number;
  assessed: number;
}

export interface TrendsSnapshot {
  dataAsOf: string | null;
  penalties: YearAmount[];
  propertyDamage: DamageYear[];
  enforcement: { keys: string[]; rows: YearStack[] };
  sections: NamedCount[];
  incidents: { keys: string[]; rows: YearStack[] };
  companies: CompanyPenalty[];
  causes: NamedCount[] | null;
  /** Same cause categories as `causes`, highest reported total cost first. Null when `causes` is null. */
  causeCosts: NamedAmount[] | null;
}

export interface PenaltyYearRow {
  year: number | null;
  proposed: number;
  assessed: number;
}

export interface DamageYearRow {
  year: number | null;
  amount: number;
  incidents: number;
}

export interface LabeledYearRow {
  year: number | null;
  label: string | null;
  count: number;
}

export interface SectionCountRow {
  section: string | null;
  count: number;
}

export interface OpidPenaltyRow {
  opid: string;
  proposed: number;
  assessed: number;
}

export interface FamilyRollupInput {
  slug: string;
  display_name: string;
  members: { opid: string; excluded?: boolean }[];
}

export function normalizeCaseType(value: string | null | undefined): CaseTypeLabel {
  const text = (value ?? "").trim().toUpperCase();
  if (!text) return "Other";
  if (text === "NOPV" || text.includes("PROBABLE VIOLATION")) return "NOPV";
  if (text === "CAO" || text.includes("CORRECTIVE ACTION")) return "CAO";
  if (text === "WL" || text.includes("WARNING")) return "Warning letter";
  if (text === "NOA" || text.includes("AMENDMENT")) return "NOA";
  if (text === "NOPSO" || text.includes("PROPOSED SAFETY")) return "NOPSO";
  if (text.includes("SAFETY ORDER")) return "Safety order";
  return "Other";
}

export function normalizeSystem(value: string | null | undefined): string {
  const text = (value ?? "").trim();
  const known = SYSTEM_TYPES.find((system) => system.toLowerCase() === text.toLowerCase());
  return known ?? "Other";
}

export function penaltiesByYear(rows: PenaltyYearRow[]): YearAmount[] {
  const byYear = new Map<number, YearAmount>();
  for (const row of rows) {
    if (!isYear(row.year)) continue;
    const current = byYear.get(row.year) ?? { year: row.year, proposed: 0, assessed: 0 };
    current.proposed += finite(row.proposed);
    current.assessed += finite(row.assessed);
    byYear.set(row.year, current);
  }
  return [...byYear.values()].sort((a, b) => a.year - b.year);
}

export function damageByYear(rows: DamageYearRow[]): DamageYear[] {
  const byYear = new Map<number, DamageYear>();
  for (const row of rows) {
    if (!isYear(row.year)) continue;
    const current = byYear.get(row.year) ?? { year: row.year, amount: 0, incidents: 0 };
    current.amount += finite(row.amount);
    current.incidents += finite(row.incidents);
    byYear.set(row.year, current);
  }
  return [...byYear.values()].sort((a, b) => a.year - b.year);
}

export function stackByYear(rows: LabeledYearRow[], keys: readonly string[]): { keys: string[]; rows: YearStack[] } {
  const used = new Set<string>();
  const byYear = new Map<number, Map<string, number>>();
  for (const row of rows) {
    if (!isYear(row.year) || row.count <= 0) continue;
    const key = keys.includes(row.label ?? "") ? (row.label as string) : keys[keys.length - 1];
    used.add(key);
    const year = byYear.get(row.year) ?? new Map<string, number>();
    year.set(key, (year.get(key) ?? 0) + row.count);
    byYear.set(row.year, year);
  }
  const kept = keys.filter((key) => used.has(key));
  const stacked = [...byYear.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([year, counts]) => ({ year, counts: kept.map((key) => counts.get(key) ?? 0) }));
  return { keys: [...kept], rows: stacked };
}

export function topSections(rows: SectionCountRow[], limit = 15): NamedCount[] {
  const merged = new Map<string, NamedCount>();
  for (const row of rows) {
    const section = normalizeCfrSection(row.section ?? "");
    if (!section || row.count <= 0 || isPartOnlyCitation(section)) continue;
    const existing = merged.get(section);
    if (existing) {
      existing.count += row.count;
      continue;
    }
    merged.set(section, { label: section, count: row.count, href: cfrHref(section), summary: cfrTrendLabel(section) });
  }
  return [...merged.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, undefined, { numeric: true }))
    .slice(0, limit);
}

/**
 * Sum proposed and assessed penalties for each company family.
 * An OpID is counted in the first family that lists it, so a shared OpID is not added twice.
 * Department of Justice amounts are not an input; only PHMSA assessed_penalty rows belong here.
 */
export function rollupCompanyPenalties(rows: OpidPenaltyRow[], families: FamilyRollupInput[], limit = 10): CompanyPenalty[] {
  const claimed = new Set<string>();
  const ranked: CompanyPenalty[] = [];
  for (const family of families) {
    let proposed = 0;
    let assessed = 0;
    let members = 0;
    for (const member of family.members) {
      if (member.excluded || claimed.has(member.opid)) continue;
      const row = rows.find((item) => item.opid === member.opid);
      claimed.add(member.opid);
      members += 1;
      if (!row) continue;
      proposed += finite(row.proposed);
      assessed += finite(row.assessed);
    }
    if (members === 0 || proposed <= 0) continue;
    ranked.push({
      slug: family.slug,
      name: family.display_name,
      href: `/companies/${family.slug}`,
      proposed,
      assessed,
    });
  }
  return ranked.sort((a, b) => b.proposed - a.proposed || a.name.localeCompare(b.name)).slice(0, limit);
}

interface CauseBucket {
  label: string;
  count: number;
  amount: number;
}

/**
 * Cause categories for both Trends cause charts.
 * Ranked by filing count, with anything past `limit` folded into Other.
 * A blank cause is left out. Returns null when fewer than three real categories exist.
 * `amount` is reported total cost. A missing amount counts as zero and is not a penalty.
 */
function causeBuckets(
  rows: { cause: string | null; count: number; amount?: number }[],
  limit = 8,
): CauseBucket[] | null {
  const cleaned = new Map<string, { count: number; amount: number }>();
  for (const row of rows) {
    const cause = (row.cause ?? "").replace(/\s+/g, " ").trim();
    if (!cause || row.count <= 0) continue;
    const current = cleaned.get(cause) ?? { count: 0, amount: 0 };
    current.count += row.count;
    current.amount += finite(row.amount ?? 0);
    cleaned.set(cause, current);
  }
  if (cleaned.size < 3) return null;
  const ranked = [...cleaned.entries()].sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]));
  const head: CauseBucket[] = ranked.slice(0, limit).map(([label, stat]) => ({
    label,
    count: stat.count,
    amount: stat.amount,
  }));
  const rest = ranked.slice(limit);
  if (rest.length > 0) {
    head.push({
      label: "Other",
      count: rest.reduce((sum, [, stat]) => sum + stat.count, 0),
      amount: rest.reduce((sum, [, stat]) => sum + stat.amount, 0),
    });
  }
  return head;
}

/** Top cause labels. Returns null when fewer than three real categories exist. */
export function topCauses(rows: { cause: string | null; count: number }[], limit = 8): NamedCount[] | null {
  const buckets = causeBuckets(rows, limit);
  if (!buckets) return null;
  return buckets.map(({ label, count }) => ({ label, count }));
}

/**
 * Reported total cost for the filing chart's cause categories, highest cost first.
 * Categories match `topCauses`, including the same Other bucket. This is a sum, not a cost per filing.
 */
export function reportedCostByCause(
  rows: { cause: string | null; count: number; amount?: number }[],
  limit = 8,
): NamedAmount[] | null {
  const buckets = causeBuckets(rows, limit);
  if (!buckets) return null;
  return [...buckets]
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label))
    .map(({ label, amount }) => ({ label, amount }));
}

export function buildTrendsSnapshot(input: {
  dataAsOf: string | null;
  penalties: PenaltyYearRow[];
  propertyDamage: DamageYearRow[];
  caseTypes: LabeledYearRow[];
  sections: SectionCountRow[];
  incidents: LabeledYearRow[];
  opidPenalties: OpidPenaltyRow[];
  families: FamilyRollupInput[];
  causes: { cause: string | null; count: number; amount?: number }[];
}): TrendsSnapshot {
  const normalizedCases = input.caseTypes.map((row) => ({
    year: row.year,
    label: normalizeCaseType(row.label),
    count: row.count,
  }));
  const normalizedIncidents = input.incidents.map((row) => ({
    year: row.year,
    label: normalizeSystem(row.label),
    count: row.count,
  }));
  return {
    dataAsOf: input.dataAsOf,
    penalties: penaltiesByYear(input.penalties),
    propertyDamage: damageByYear(input.propertyDamage),
    enforcement: stackByYear(normalizedCases, CASE_TYPE_ORDER),
    sections: topSections(input.sections),
    incidents: stackByYear(normalizedIncidents, [...SYSTEM_TYPES, "Other"]),
    companies: rollupCompanyPenalties(input.opidPenalties, input.families),
    causes: topCauses(input.causes),
    causeCosts: reportedCostByCause(input.causes),
  };
}

function isYear(value: number | null): value is number {
  return value != null && Number.isInteger(value) && value >= 1900 && value <= 2100;
}

function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}
