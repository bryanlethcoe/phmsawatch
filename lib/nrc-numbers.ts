/**
 * PHMSA stores the NRC report number in NRC_RPT_NUM plus a messy
 * ADDITIONAL_NRC_REPORT_NUMBERS field. Placeholder text means there is no number.
 * Additional numbers are sometimes comma-separated. Excel also writes a run of
 * report numbers as one thousands-grouped digit string: `14,771,001,477,264`
 * is 1477100 and 1477264, not an 8-digit number plus a leftover. NRC SEQNOS are
 * 6 or 7 digits, from the 1990s through the current series near 1,480,000.
 */

const PLACEHOLDER = /NOT\s+REQUIRED|NOT\s+APPLICABLE|NOT\s+REPORTED|NOT\s+AVAILABLE|NONE\s+REPORTED|SEE\s+NARRATIVE|UNKNOWN|UNDETERMINED|^N\/?A$|^NONE$|^NULL$|^UNK$/i;

export function parseNrcReportNumbers(...parts: unknown[]): string[] {
  const found: string[] = [];
  for (const part of parts) {
    if (part == null) continue;
    if (Array.isArray(part)) {
      found.push(...parseNrcReportNumbers(...part));
      continue;
    }
    if (typeof part === "number" && Number.isFinite(part)) {
      found.push(...splitDigits(String(Math.trunc(Math.abs(part)))));
      continue;
    }
    if (typeof part !== "string") continue;
    const text = part.trim();
    if (!text || !/\d/.test(text)) continue;
    found.push(...numbersFromText(text));
  }
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const number of found) {
    if (seen.has(number)) continue;
    seen.add(number);
    unique.push(number);
  }
  return unique;
}

export function nrcNumbersProvided(input: object): boolean {
  return (
    "nrc_rpt_num" in input ||
    "NRC_RPT_NUM" in input ||
    "additional_nrc_report_numbers" in input ||
    "ADDITIONAL_NRC_REPORT_NUMBERS" in input ||
    "nrc_report_numbers" in input
  );
}

function numbersFromText(text: string): string[] {
  if (!/\d{5,}/.test(text) && PLACEHOLDER.test(text)) return [];
  const chunks = text.split(/[;/|&]|\band\b|\s+/i);
  const out: string[] = [];
  for (const chunk of chunks) {
    const bits = chunk.split(",").map((bit) => bit.trim()).filter(Boolean);
    let index = 0;
    while (index < bits.length) {
      const assembled = assembleThousands(bits, index);
      if (assembled) {
        out.push(...splitDigits(assembled.digits));
        index = assembled.next;
        continue;
      }
      out.push(...splitDigits(bits[index]?.replace(/\D/g, "") ?? ""));
      index += 1;
    }
  }
  return out;
}

/**
 * "1,451,754" is one report number. "1451754,1451800" is two.
 * "14,771,001,477,264" is the thousands-grouped form of 14771001477264.
 */
function assembleThousands(bits: string[], start: number): { digits: string; next: number } | null {
  const first = bits[start] ?? "";
  if (!/^\d{1,3}$/.test(first)) return null;
  if (start + 1 >= bits.length || !/^\d{3}$/.test(bits[start + 1] ?? "")) return null;
  let digits = first;
  let index = start + 1;
  while (index < bits.length && /^\d{3}$/.test(bits[index] ?? "")) {
    digits += bits[index];
    index += 1;
  }
  if (digits.length < 6) return null;
  return { digits, next: index };
}

/**
 * Split a digit run into NRC report numbers. A 6- or 7-digit value in range is one number.
 * An 8-digit token such as 14774171 is not a SEQNOS and must not be truncated to 1477417.
 * Longer runs are accepted only when every digit belongs to a 6- or 7-digit SEQNOS.
 */
function splitDigits(digits: string): string[] {
  if (!digits) return [];
  const partitioned = partitionSeqnos(digits);
  if (!partitioned) return [];
  if (partitioned.some((piece) => piece.length !== 6 && piece.length !== 7)) return [];
  if (partitioned.join("") !== digits) return [];
  return partitioned;
}

const MIN_SEQNOS = 100_000;
const MAX_SEQNOS = 2_000_000;

function validSeqnos(digits: string): boolean {
  if (!/^\d{6,7}$/.test(digits)) return false;
  const number = Number(digits);
  if (digits.length === 6) return number >= MIN_SEQNOS;
  return number >= 1_000_000 && number <= MAX_SEQNOS;
}

/** Prefer a 7-digit number when both a 6- and a 7-digit cut are in range. */
function partitionSeqnos(digits: string): string[] | null {
  const memo = new Map<number, string[] | null>();
  const walk = (index: number): string[] | null => {
    if (index === digits.length) return [];
    if (memo.has(index)) return memo.get(index) ?? null;
    for (const width of [7, 6]) {
      if (index + width > digits.length) continue;
      const piece = digits.slice(index, index + width);
      if (!validSeqnos(piece)) continue;
      const rest = walk(index + width);
      if (rest) {
        const found = [piece, ...rest];
        memo.set(index, found);
        return found;
      }
    }
    memo.set(index, null);
    return null;
  };
  return walk(0);
}
