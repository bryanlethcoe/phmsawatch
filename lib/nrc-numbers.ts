/**
 * PHMSA stores the NRC report number in NRC_RPT_NUM plus a messy
 * ADDITIONAL_NRC_REPORT_NUMBERS field. Placeholder text means there is no number.
 * Additional numbers are sometimes comma-separated, and sometimes the commas
 * (including thousands separators) have been stripped so several numbers sit in one digit run.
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

/** "1,451,754" is one report number. "1451754,1451800" is two. */
function assembleThousands(bits: string[], start: number): { digits: string; next: number } | null {
  const first = bits[start] ?? "";
  if (!/^\d{1,3}$/.test(first)) return null;
  if (start + 1 >= bits.length || !/^\d{3}$/.test(bits[start + 1] ?? "")) return null;
  let digits = first;
  let index = start + 1;
  while (index < bits.length && /^\d{3}$/.test(bits[index] ?? "") && digits.length + 3 <= 8) {
    digits += bits[index];
    index += 1;
    if (digits.length >= 6 && (index >= bits.length || !/^\d{3}$/.test(bits[index] ?? ""))) break;
  }
  if (digits.length < 6 || digits.length > 8) return null;
  return { digits, next: index };
}

function splitDigits(digits: string): string[] {
  if (!digits) return [];
  if (digits.length < 6) return [];
  if (digits.length <= 8) return [digits];
  const out: string[] = [];
  let index = 0;
  while (index < digits.length) {
    const rest = digits.length - index;
    if (rest >= 6 && rest <= 8) {
      out.push(digits.slice(index));
      break;
    }
    if (rest < 6) break;
    const take = chooseWidth(rest);
    out.push(digits.slice(index, index + take));
    index += take;
  }
  return out;
}

function chooseWidth(rest: number): number {
  for (const width of [7, 6, 8]) {
    const after = rest - width;
    if (after === 0 || (after >= 6 && (after <= 8 || after % 7 === 0 || after % 6 === 0))) return width;
  }
  return 7;
}
