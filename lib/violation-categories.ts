import { collapseWhitespace, stripZeroWidth } from "@/lib/text-normalize";

/**
 * One violation-category normalizer. Strips outer straight double quotes,
 * zero-width characters, and repeated spaces. Internal quotes stay, so a
 * name such as `JET "A" FUEL` is unchanged.
 * `"Integrity Management` → `Integrity Management`,
 * `Welding of Steel in Pipelines "` → `Welding of Steel in Pipelines`.
 */
export function normalizeViolationCategory(value: string): string {
  let text = collapseWhitespace(stripZeroWidth(value));
  let previous = "";
  while (text !== previous) {
    previous = text;
    if (text.startsWith('"')) text = text.slice(1);
    if (text.endsWith('"')) text = text.slice(0, -1);
    text = collapseWhitespace(text);
  }
  return text;
}

/** Normalize, drop blanks, and keep the first copy of each category. */
export function normalizeViolationCategories(values: readonly unknown[]): string[] {
  const seen = new Set<string>();
  const categories: string[] = [];
  for (const value of values) {
    if (typeof value !== "string") continue;
    const clean = normalizeViolationCategory(value);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    categories.push(clean);
  }
  return categories;
}
