import { safeDecode } from "@/lib/format";

/** Straight and curly quotes that showed up inside stored 49 CFR citations. */
const CFR_QUOTES = /["“”'‘’]/g;

/**
 * One citation normalizer. Strips quote characters, trims, drops trailing
 * commas and semicolons, and collapses repeated whitespace.
 * `"195.492` → `195.492`, `195.589(c)"` → `195.589(c)`.
 */
export function normalizeCfrSection(value: string): string {
  let text = value.replace(CFR_QUOTES, "");
  text = text.replace(/\s+/g, " ").trim();
  let previous = "";
  while (text !== previous) {
    previous = text;
    text = text.replace(/[,;]+$/g, "").replace(/\s+/g, " ").trim();
  }
  return text;
}

/** Normalize, drop blanks, and keep the first copy of each section. */
export function normalizeCfrSections(values: readonly unknown[]): string[] {
  const seen = new Set<string>();
  const sections: string[] = [];
  for (const value of values) {
    if (typeof value !== "string") continue;
    const clean = normalizeCfrSection(value);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    sections.push(clean);
  }
  return sections;
}

export function sortedCfrSections(values: readonly unknown[]): string[] {
  return normalizeCfrSections(values).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/**
 * A bare part token, such as `195` or `Part 40`, cites the part in general.
 * `195.402(a)` is a section and is not part-only. Pipeline parts are 190–199.
 */
export function isPartOnlyCitation(section: string): boolean {
  const clean = normalizeCfrSection(section);
  const match = clean.match(/^(?:part\s+)?(\d+)$/i);
  if (!match) return false;
  const part = Number(match[1]);
  return part === 40 || (part >= 190 && part <= 199);
}

/** `195` → `Part 195 (general)`. A real section is returned unchanged. */
export function cfrCitationLabel(section: string): string {
  const clean = normalizeCfrSection(section);
  if (!clean) return section.trim();
  if (!isPartOnlyCitation(clean)) return clean;
  const part = clean.match(/(\d+)/)?.[1] ?? clean;
  return `Part ${part} (general)`;
}

/** Link text. Part-only tokens omit the section sign. */
export function cfrCitationText(section: string): string {
  if (isPartOnlyCitation(section)) return cfrCitationLabel(section);
  const clean = normalizeCfrSection(section);
  return `§${clean || section.trim()}`;
}

/** Specific sections first, then part-only tokens. Neither group is a ranking. */
export function displayCfrSections(values: readonly unknown[]): string[] {
  const sections: string[] = [];
  const parts: string[] = [];
  for (const section of normalizeCfrSections(values)) {
    if (isPartOnlyCitation(section)) parts.push(section);
    else sections.push(section);
  }
  const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
  sections.sort(byName);
  parts.sort(byName);
  return [...sections, ...parts];
}

export function partitionCfrCitations<T extends { section: string }>(rows: readonly T[]): { sections: T[]; parts: T[] } {
  const sections: T[] = [];
  const parts: T[] = [];
  for (const row of rows) {
    if (isPartOnlyCitation(row.section)) parts.push(row);
    else sections.push(row);
  }
  return { sections, parts };
}

/** True when the case cites at least one real section, not only a bare part. */
export function hasSpecificCfrCitation(values: unknown): boolean {
  const list = Array.isArray(values) ? values : [];
  return normalizeCfrSections(list).some((section) => !isPartOnlyCitation(section));
}

export function sectionSlugFromCfr(section: string): string {
  return normalizeCfrSection(section)
    .toLowerCase()
    .replaceAll(".", "-")
    .replace(/[()]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Site path for a 49 CFR section or part page. */
export function cfrHref(section: string): string {
  return `/cfr/${sectionSlugFromCfr(section)}`;
}

export function canonicalCfrSlug(param: string): string {
  return sectionSlugFromCfr(safeDecode(param));
}

/** Old links that still contain quotes (or other scrubbed characters) go to the clean slug. */
export function cfrRedirectTarget(param: string): string | null {
  const decoded = safeDecode(param);
  const canonical = sectionSlugFromCfr(decoded);
  if (!canonical || canonical === decoded) return null;
  return cfrHref(canonical);
}

function chooseCfrDisplay(normalized: readonly string[]): string {
  const unique = [...new Set(normalized.filter((section) => section.length > 0))];
  const withParen = unique.filter((section) => section.includes("("));
  const withDot = unique.filter((section) => section.includes("."));
  const choices = withParen.length > 0 ? withParen : withDot.length > 0 ? withDot : unique;
  return choices.sort((a, b) => b.length - a.length || a.localeCompare(b, undefined, { numeric: true }))[0] ?? "";
}

/**
 * Stored strings for this page. Quote and spacing variants of one section are included.
 * A different section that happens to share the slug, such as `192.605.a` beside `192.605(a)`, is not.
 */
export function cfrSectionAliases(rawSections: readonly string[], param: string): string[] {
  const decoded = safeDecode(param).trim();
  const canonical = sectionSlugFromCfr(decoded);
  const requested = normalizeCfrSection(decoded);
  if (!canonical && !requested) return [];
  const slugMatches = rawSections.filter((section) => {
    const clean = normalizeCfrSection(section);
    if (!clean) return false;
    return sectionSlugFromCfr(section) === canonical || clean === requested;
  });
  const normalized = slugMatches.map((section) => normalizeCfrSection(section));
  const exact = normalized.find((section) => section === requested && /[.(]/.test(section));
  const target = exact || chooseCfrDisplay(normalized);
  if (!target) return [];
  const hits: string[] = [];
  const seen = new Set<string>();
  for (const section of slugMatches) {
    if (seen.has(section) || normalizeCfrSection(section) !== target) continue;
    seen.add(section);
    hits.push(section);
  }
  return hits;
}

/** Prefer a real citation (`192.605(a)`) over a slug-shaped leftover. */
export function displayCfrSection(aliases: readonly string[]): string {
  return chooseCfrDisplay(aliases.map((section) => normalizeCfrSection(section)));
}

export interface CfrRewritePlan {
  next: string[];
  changed: boolean;
  duplicatesMerged: number;
  blanksDropped: number;
}

/** Same-case rewrite: one normalized section, no empty entries. Does not drop the case. */
export function planCfrRewrite(current: readonly unknown[]): CfrRewritePlan {
  const next = normalizeCfrSections(current);
  const seen = new Set<string>();
  let duplicatesMerged = 0;
  let blanksDropped = 0;
  for (const value of current) {
    const clean = typeof value === "string" ? normalizeCfrSection(value) : "";
    if (!clean) {
      blanksDropped += 1;
      continue;
    }
    if (seen.has(clean)) duplicatesMerged += 1;
    else seen.add(clean);
  }
  const original = current.map((item) => (typeof item === "string" ? item : ""));
  const changed = original.length !== next.length || original.some((item, index) => item !== next[index]);
  return { next, changed, duplicatesMerged, blanksDropped };
}
