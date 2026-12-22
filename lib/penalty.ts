import { formatDate, formatMoney, formatNumber } from "@/lib/format";

const REDUCTION_REASONS = [
  "Not constitute violation of the regulation",
  "Operator demonstrated an alternate method",
  "Ability to continue in business",
  "Regulation changed or deleted",
  "Statute of limitations",
  "Additional evidence",
  "Not enough evidence",
  "Operator Cooperation",
  "Penalty Recalculation",
  "Small business",
  "Other",
];

export interface PenaltyRecord {
  record_type: string;
  proposed_penalty: number | null;
  assessed_penalty: number | null;
  collected_penalty: number | null;
  latest_order_type: string | null;
  latest_order_date: string | null;
  closed_date: string | null;
  status: string | null;
  resolution_type?: string | null;
  resolution_date?: string | null;
  penalty_withdrawn_date?: string | null;
  penalty_reduction_basis?: string[] | null;
}

export interface DojResolution {
  civil_penalty: number | null;
  case_numbers: string[];
  cpfs: string[];
}

export interface CivilPenaltyView {
  line: string;
  basis: string | null;
  relatedCpfs: string[];
}

/** One civil-penalty line for an enforcement case. Incidents return null. */
export function civilPenaltyView(record: PenaltyRecord, doj?: DojResolution | null, cpf?: string): CivilPenaltyView | null {
  if (record.record_type !== "enforcement") return null;
  const proposed = record.proposed_penalty;
  const assessed = record.assessed_penalty;
  const hasProposed = proposed != null && proposed > 0;
  const withdrawn = isWithdrawn(record);
  const order = orderLabel(record);
  const parts: string[] = [];

  if (hasProposed) parts.push(`Proposed ${formatMoney(proposed)}`);
  else if (proposed === 0) parts.push(`Proposed ${formatMoney(0)}`);
  else parts.push("No proposed civil penalty");

  const dojAmount = doj?.civil_penalty ?? null;
  const phmsaKeptPenalty = assessed != null && assessed > 0 && !withdrawn;
  if (dojAmount != null && !phmsaKeptPenalty && (withdrawn || assessed === 0 || assessed == null)) {
    if (withdrawn || (hasProposed && (assessed == null || assessed === 0))) parts.push("Withdrawn by PHMSA");
    const numbers = (doj?.case_numbers ?? []).filter(Boolean).join(", ");
    parts.push(
      `Resolved through DOJ for ${formatMoney(dojAmount)}${numbers ? ` (${numbers})` : ""}, per PHMSA's DOJ cases listing`,
    );
  } else if (withdrawn) {
    parts.push("Withdrawn, no penalty");
  } else if (assessed === 0) {
    parts.push("Assessed $0");
    if (order) parts.push(order);
  } else if (assessed != null && assessed > 0) {
    let text = `Assessed ${formatMoney(assessed)}`;
    if (hasProposed && proposed != null && assessed !== proposed) text += ` (${signedPercent(assessed, proposed)})`;
    parts.push(text);
    if (order) parts.push(order);
  } else if (hasProposed) {
    parts.push("Not yet assessed");
  } else if (order) {
    parts.push(order);
  }

  if (dojAmount != null && phmsaKeptPenalty) {
    const numbers = (doj?.case_numbers ?? []).filter(Boolean).join(", ");
    parts.push(
      `DOJ civil penalty ${formatMoney(dojAmount)}${numbers ? ` (${numbers})` : ""}, per PHMSA's DOJ cases listing`,
    );
  }

  if (record.collected_penalty != null && !withdrawn) {
    parts.push(`Collected ${formatMoney(record.collected_penalty)}`);
  }

  const related = (doj?.cpfs ?? []).filter((id) => id && id !== cpf);
  return { line: parts.join(" · "), basis: basisLabel(record.penalty_reduction_basis), relatedCpfs: related };
}

export function reductionPercent(assessed: number, proposed: number): number | null {
  if (!(proposed > 0)) return null;
  return ((assessed - proposed) / proposed) * 100;
}

export function formatSignedPercent(assessed: number, proposed: number): string | null {
  const pct = reductionPercent(assessed, proposed);
  if (pct == null) return null;
  const rounded = Math.round(pct * 10) / 10;
  const abs = Math.abs(rounded).toFixed(1);
  return `${rounded < 0 ? "−" : "+"}${abs}%`;
}

export function tallyProposed(records: { record_type: string; proposed_penalty: number | null }[]): number {
  let proposed = 0;
  for (const record of records) {
    if (record.record_type !== "enforcement" || record.proposed_penalty == null) continue;
    proposed += record.proposed_penalty;
  }
  return proposed;
}

/** Real assessed amounts only. A null assessment is omitted. A zero assessment is counted. */
export function tallyAssessed(
  records: { record_type: string; assessed_penalty: number | null; date?: string | null }[],
): { assessed: number; cases: number; since: number | null } {
  let assessed = 0;
  let cases = 0;
  let since: number | null = null;
  for (const record of records) {
    if (record.record_type !== "enforcement" || record.assessed_penalty == null) continue;
    assessed += record.assessed_penalty;
    cases += 1;
    const year = Number((record.date ?? "").slice(0, 4));
    if (Number.isInteger(year) && year >= 1900 && year <= 2100) {
      since = since == null ? year : Math.min(since, year);
    }
  }
  return { assessed, cases, since };
}

/** Proposed and assessed totals for one set of cases. The percent compares those two sums. */
export function aggregatePenaltyText(
  proposed: number,
  assessed: number,
  assessedCases: number,
  money: (value: number) => string = formatMoney,
): string | null {
  const showProposed = proposed > 0;
  const showAssessed = assessedCases > 0;
  if (!showProposed && !showAssessed) return null;
  const parts: string[] = [];
  if (showProposed) parts.push(`${money(proposed)} proposed`);
  if (showAssessed) {
    const pct = showProposed ? formatSignedPercent(assessed, proposed) : null;
    parts.push(`${money(assessed)} assessed${pct ? ` (${pct})` : ""}`);
  }
  return parts.join(" · ");
}

export function assessedHomeQualifier(input: {
  assessed: number;
  proposed: number;
  cases: number;
  since: number | null;
}): string {
  const casesLabel = input.cases === 1 ? "case" : "cases";
  const scope =
    input.cases > 0 && input.since != null
      ? `across ${formatNumber(input.cases)} ${casesLabel} since ${input.since}`
      : input.cases > 0
        ? `across ${formatNumber(input.cases)} ${casesLabel}`
        : input.since != null
          ? `since ${input.since}`
          : "";
  const pct = formatSignedPercent(input.assessed, input.proposed);
  return [scope, pct ? `${pct} vs proposed` : "", "DOJ settlements excluded"].filter(Boolean).join(" · ");
}

export function cleanReductionBasis(value: string | string[] | null | undefined): string[] {
  const raw = Array.isArray(value) ? value.join(";") : (value ?? "");
  if (!raw.trim()) return [];
  const found: string[] = [];
  let rest = raw;
  const phrases = [...REDUCTION_REASONS].sort((a, b) => b.length - a.length);
  let moved = true;
  while (moved && rest.trim()) {
    moved = false;
    for (const phrase of phrases) {
      const index = rest.toLowerCase().indexOf(phrase.toLowerCase());
      if (index < 0) continue;
      found.push(phrase);
      rest = `${rest.slice(0, index)} ${rest.slice(index + phrase.length)}`;
      moved = true;
    }
  }
  const leftover = rest.replace(/[;,.]+/g, " ").replace(/\s+/g, " ").trim();
  if (leftover.length > 40) return [];
  return [...new Set(found)];
}

function isWithdrawn(record: PenaltyRecord): boolean {
  if (record.penalty_withdrawn_date) return true;
  if (/withdraw/i.test(record.resolution_type ?? "")) return true;
  const closed = Boolean(record.closed_date) || /^closed$/i.test(record.status ?? "");
  return closed && record.assessed_penalty == null && record.proposed_penalty != null && record.proposed_penalty > 0;
}

function orderLabel(record: PenaltyRecord): string | null {
  const type = (record.resolution_type ?? record.latest_order_type ?? "").trim();
  if (!type || /withdraw/i.test(type)) return null;
  const date = record.resolution_date ?? record.latest_order_date;
  return date ? `${type}, ${formatDate(date)}` : type;
}

function basisLabel(values: string[] | null | undefined): string | null {
  const cleaned = cleanReductionBasis(values);
  if (cleaned.length === 0) return null;
  return `Reduction basis: ${cleaned.join("; ")}`;
}

function signedPercent(assessed: number, proposed: number): string {
  return formatSignedPercent(assessed, proposed) ?? "+0.0%";
}
