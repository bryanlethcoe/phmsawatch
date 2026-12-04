/**
 * Contact redaction for narratives.
 *
 * PHMSA incident narratives and NRC description text both go through
 * `redactNarrative`. Email addresses and phone numbers are removed here.
 *
 * Name redaction is an offline pass. `redactNames` is the hook for that pass:
 * replace this function (or run the same helper over a file before import) and
 * both PHMSA narratives and NRC descriptions pick it up. Display code calls
 * `redactNarrative` again, so a deployed change covers text already in the database.
 * The hook currently returns its input unchanged.
 */

const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;

// Requires separators so report numbers, coordinates, and dollar amounts stay intact.
const PHONE = /(?:\+?1[\s.-])?(?:\(\d{3}\)[\s.-]?|\b\d{3}[\s.-])\d{3}[\s.-]\d{4}\b/g;

export function redactContacts(value: string): string {
  return value.replace(EMAIL, "[redacted]").replace(PHONE, "[redacted]");
}

/** Offline name-redaction hook. See the file comment. */
export function redactNames(value: string): string {
  return value;
}

export function redactNarrative(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const redacted = redactNames(redactContacts(trimmed)).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return redacted.length ? redacted : null;
}
