/** Zero-width and BOM characters that showed up in stored labels and names. */
const ZERO_WIDTH = /[\u200B\u200C\u200D\u2060\uFEFF]/g;

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

export function stripZeroWidth(value: string): string {
  return value.replace(ZERO_WIDTH, "");
}

function fromCodePoint(code: number): string {
  if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) return "";
  try {
    return String.fromCodePoint(code);
  } catch {
    return "";
  }
}

/** Decode named and numeric HTML entities. `&AMP;` and `&amp;` both become `&`. */
export function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-fA-F]+);/gi, (_, hex: string) => fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, digits: string) => fromCodePoint(Number(digits)))
    .replace(/&([a-zA-Z]+);/g, (match, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? match);
}

export function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/**
 * Collapse repeated spaces in a structured name. Spelling, punctuation,
 * unbalanced parentheses, and an internal okina backtick stay.
 */
export function collapseNameSpaces(value: string | null | undefined): string | null {
  if (value == null) return null;
  const text = collapseWhitespace(stripZeroWidth(value));
  return text.length ? text : null;
}
