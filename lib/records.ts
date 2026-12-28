import { cfrHref, normalizeCfrSection, normalizeCfrSections, sectionSlugFromCfr } from "@/lib/cfr";
import { normalizeViolationCategories } from "@/lib/violation-categories";
import { safeDecode } from "@/lib/format";
import { parseRelatedIncidentReports, relatedReportsProvided } from "@/lib/incident-links";
import { cleanReductionBasis, tallyAssessed, tallyProposed } from "@/lib/penalty";
import { nameQueryHit } from "@/lib/name-search";
import { nrcNumbersProvided, parseNrcReportNumbers } from "@/lib/nrc-numbers";
import { redactNarrative } from "@/lib/redact";
import type {
  CfrSectionSummary,
  DatasetSummary,
  OperatorSummary,
  PhmsaRecord,
  PhmsaRecordType,
  RecordType,
  SearchFilters,
  SeedFile,
} from "@/lib/types";
import { SYSTEM_TYPES } from "@/lib/types";

const SYSTEM_TYPE_SET = new Set<string>(SYSTEM_TYPES);

export function isRecordType(value: string): value is PhmsaRecordType {
  return value === "enforcement" || value === "incident";
}

export function isBrowseRecordType(value: string): value is RecordType {
  return value === "enforcement" || value === "incident" || value === "nrc";
}

export function isSystemType(value: string): boolean {
  return SYSTEM_TYPE_SET.has(value);
}

function asString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function resolutionProvided(input: object): boolean {
  return (
    "resolution_type" in input ||
    "resolution_date" in input ||
    "penalty_withdrawn_date" in input ||
    "region_withdrawn_date" in input ||
    "Region_Withdrawn_Date" in input ||
    "penalty_reduction_basis" in input ||
    "basis_for_penalty_reduction" in input ||
    "Basis_for_penalty_reduction" in input
  );
}

function basisValue(value: unknown): string | string[] | null {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string");
  if (typeof value === "string") return value;
  return null;
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

export function normalizeRecord(input: Partial<PhmsaRecord> & Record<string, unknown>): PhmsaRecord | null {
  const caseId = asString(input.case_or_report_id);
  const opid = asString(input.opid);
  const operator = asString(input.operator_name);
  const recordType = asString(input.record_type);
  if (!caseId || !opid || !operator || !recordType || !isRecordType(recordType)) return null;

  return {
    opid,
    operator_name: operator,
    // Blank Pipeline_Type in the PHMSA raw file arrives as null and stays null.
    system_type: asString(input.system_type),
    pipeline_type_raw: asString(input.pipeline_type_raw),
    state: asString(input.state),
    region: asString(input.region),
    record_type: recordType,
    case_or_report_id: caseId,
    case_type: asString(input.case_type),
    how_discovered: asString(input.how_discovered),
    date: asString(input.date)?.slice(0, 10) ?? null,
    closed_date: asString(input.closed_date)?.slice(0, 10) ?? null,
    latest_order_type: asString(input.latest_order_type),
    latest_order_date: asString(input.latest_order_date)?.slice(0, 10) ?? null,
    title: asString(input.title) ?? `${operator} (${caseId})`,
    summary: asString(input.summary) ?? "",
    narrative: redactNarrative(asString(input.narrative)),
    violation_categories: normalizeViolationCategories(Array.isArray(input.violation_categories) ? input.violation_categories : []),
    cfr_sections: normalizeCfrSections(asStringList(input.cfr_sections)),
    notice_actions: asString(input.notice_actions),
    cause: asString(input.cause),
    subcause: asString(input.subcause),
    commodity: asString(input.commodity),
    city: asString(input.city),
    facility_name: asString(input.facility_name),
    proposed_penalty: asNumber(input.proposed_penalty),
    assessed_penalty: asNumber(input.assessed_penalty),
    collected_penalty: asNumber(input.collected_penalty),
    resolution_type: resolutionProvided(input) ? asString(input.resolution_type) ?? asString(input.latest_order_type) : undefined,
    resolution_date: resolutionProvided(input) ? asString(input.resolution_date)?.slice(0, 10) ?? asString(input.latest_order_date)?.slice(0, 10) ?? null : undefined,
    penalty_withdrawn_date: resolutionProvided(input)
      ? asString(input.penalty_withdrawn_date)?.slice(0, 10) ??
        asString(input.region_withdrawn_date)?.slice(0, 10) ??
        asString(input.Region_Withdrawn_Date)?.slice(0, 10) ??
        null
      : undefined,
    penalty_reduction_basis: resolutionProvided(input)
      ? cleanReductionBasis(
          basisValue(input.penalty_reduction_basis) ??
            basisValue(input.basis_for_penalty_reduction) ??
            basisValue(input.Basis_for_penalty_reduction),
        )
      : undefined,
    status: asString(input.status),
    source_url: asString(input.source_url),
    source_page: asString(input.source_page),
    data_as_of: asString(input.data_as_of),
    fatalities: asNumber(input.fatalities),
    injuries: asNumber(input.injuries),
    property_damage: asNumber(input.property_damage),
    property_damage_current: asNumber(input.property_damage_current),
    nrc_report_numbers: nrcNumbersProvided(input)
      ? parseNrcReportNumbers(
          input.nrc_rpt_num,
          input.NRC_RPT_NUM,
          input.additional_nrc_report_numbers,
          input.ADDITIONAL_NRC_REPORT_NUMBERS,
          input.nrc_report_numbers,
        )
      : undefined,
    related_incident_reports: relatedReportsProvided(input) ? parseRelatedIncidentReports(input) : undefined,
  };
}

export function normalizeSeed(input: SeedFile): { meta: SeedFile["meta"]; records: PhmsaRecord[] } {
  const records: PhmsaRecord[] = [];
  for (const raw of input.records) {
    const record = normalizeRecord(raw as Partial<PhmsaRecord> & Record<string, unknown>);
    if (record) records.push(record);
  }
  records.sort(compareRecordsByDate);
  return { meta: input.meta ?? {}, records };
}

export function compareRecordsByDate(a: PhmsaRecord, b: PhmsaRecord): number {
  const date = (b.date ?? "").localeCompare(a.date ?? "");
  if (date !== 0) return date;
  return a.case_or_report_id.localeCompare(b.case_or_report_id);
}

export function emptyFilters(): SearchFilters {
  return { q: "", recordType: "all", systemType: "", cfr: "", location: "", year: "", linked: false, company: "" };
}

export function parseSearchFilters(params: URLSearchParams | Record<string, string | string[] | undefined>): SearchFilters {
  const read = (key: string): string => {
    if (params instanceof URLSearchParams) return (params.get(key) ?? "").trim();
    const value = params[key];
    const raw = Array.isArray(value) ? value[0] : value;
    return (raw ?? "").trim();
  };

  const type = read("type");
  const system = read("system");
  const year = read("year");
  const company = read("company").toLowerCase();
  return {
    q: read("q").slice(0, 200),
    recordType: type === "enforcement" || type === "incident" || type === "nrc" ? type : "all",
    systemType: isSystemType(system) ? system : "",
    cfr: read("cfr").slice(0, 80),
    location: read("loc").slice(0, 40),
    year: /^(19|20)\d{2}$/.test(year) ? year : "",
    linked: read("linked") === "1",
    company: /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(company) && company.length <= 80 ? company : "",
  };
}

export function hasActiveFilters(filters: SearchFilters): boolean {
  return Boolean(
    filters.q ||
      filters.recordType !== "all" ||
      filters.systemType ||
      filters.cfr ||
      filters.location ||
      filters.year ||
      filters.linked ||
      filters.company,
  );
}

export function filterQuery(filters: SearchFilters): Record<string, string> {
  const query: Record<string, string> = {};
  if (filters.q) query.q = filters.q;
  if (filters.recordType !== "all") query.type = filters.recordType;
  if (filters.systemType) query.system = filters.systemType;
  if (filters.cfr) query.cfr = filters.cfr;
  if (filters.location) query.loc = filters.location;
  if (filters.year) query.year = filters.year;
  if (filters.linked) query.linked = "1";
  if (filters.company) query.company = filters.company;
  return query;
}

/** Keep filings whose OpID is in the company family. Null means no company filter. */
export function recordsInOpids(records: PhmsaRecord[], opids: string[] | null): PhmsaRecord[] {
  if (!opids) return records;
  const allowed = new Set(opids);
  return records.filter((record) => allowed.has(record.opid));
}

export function filterRecords(records: PhmsaRecord[], filters: SearchFilters): PhmsaRecord[] {
  const q = filters.q.trim().toLowerCase();
  const cfr = filters.cfr.trim().toLowerCase();
  const location = filters.location.trim().toLowerCase();

  return records
    .filter((record) => {
      if (filters.recordType !== "all" && record.record_type !== filters.recordType) return false;
      if (filters.systemType && record.system_type !== filters.systemType) return false;
      if (cfr) {
        const cited = record.cfr_sections.some((section) => section.toLowerCase().includes(cfr));
        if (!cited) return false;
      }
      if (location) {
        const state = (record.state ?? "").toLowerCase();
        const region = (record.region ?? "").toLowerCase();
        if (state !== location && region !== location) return false;
      }
      if (filters.year && (record.date ?? "").slice(0, 4) !== filters.year) return false;
      if (q) {
        const haystack = [
          record.operator_name,
          record.opid,
          record.case_or_report_id,
          record.title,
          record.summary,
          record.city,
          record.case_type,
          record.cause,
          record.commodity,
          record.facility_name,
          record.status,
          record.system_type,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!nameQueryHit(record.operator_name, haystack, filters.q)) return false;
      }
      return true;
    })
    .sort(compareRecordsByDate);
}

export function summarizeRecords(records: PhmsaRecord[]): DatasetSummary {
  const operators = new Set<string>();
  let enforcement = 0;
  let incident = 0;
  for (const record of records) {
    operators.add(record.opid);
    if (record.record_type === "enforcement") enforcement += 1;
    else incident += 1;
  }
  const assessed = tallyAssessed(records);
  const damage = tallyPropertyDamage(records);
  return {
    total: records.length,
    enforcement,
    incident,
    nrc: 0,
    operators: operators.size,
    proposed_penalty: tallyProposed(records),
    assessed_penalty: assessed.assessed,
    assessed_cases: assessed.cases,
    assessed_since: assessed.since,
    property_damage: damage.amount,
    property_damage_incidents: damage.incidents,
  };
}

/** Incident filings only. A null amount is not treated as zero and is left out of the count. */
export function tallyPropertyDamage(records: { record_type: string; property_damage?: number | null }[]): {
  amount: number;
  incidents: number;
} {
  let amount = 0;
  let incidents = 0;
  for (const record of records) {
    if (record.record_type !== "incident" || record.property_damage == null) continue;
    amount += record.property_damage;
    incidents += 1;
  }
  return { amount, incidents };
}

export function collectYears(records: PhmsaRecord[]): number[] {
  const years = new Set<number>();
  for (const record of records) {
    const year = Number((record.date ?? "").slice(0, 4));
    if (Number.isInteger(year) && year >= 1900 && year <= 2100) years.add(year);
  }
  return [...years].sort((a, b) => b - a);
}

export function collectLocations(records: PhmsaRecord[]): { regions: string[]; states: string[] } {
  const regions = new Set<string>();
  const states = new Set<string>();
  for (const record of records) {
    if (record.region) regions.add(record.region);
    if (record.state) states.add(record.state);
  }
  return {
    regions: [...regions].sort((a, b) => a.localeCompare(b)),
    states: [...states].sort((a, b) => a.localeCompare(b)),
  };
}

export function buildOperators(records: PhmsaRecord[]): OperatorSummary[] {
  const grouped = new Map<string, OperatorSummary & { names: Map<string, number> }>();

  for (const record of records) {
    let entry = grouped.get(record.opid);
    if (!entry) {
      entry = {
        opid: record.opid,
        operator_name: record.operator_name,
        enforcement_count: 0,
        incident_count: 0,
        record_count: 0,
        proposed_penalty: 0,
        assessed_penalty: 0,
        assessed_cases: 0,
        system_types: [],
        states: [],
        regions: [],
        latest_date: record.date,
        names: new Map([[record.operator_name, 1]]),
      };
      grouped.set(record.opid, entry);
    } else {
      entry.names.set(record.operator_name, (entry.names.get(record.operator_name) ?? 0) + 1);
      if ((record.date ?? "") > (entry.latest_date ?? "")) entry.latest_date = record.date;
    }

    entry.record_count += 1;
    if (record.record_type === "enforcement") entry.enforcement_count += 1;
    else entry.incident_count += 1;
    if (record.record_type === "enforcement" && record.proposed_penalty != null) entry.proposed_penalty += record.proposed_penalty;
    if (record.record_type === "enforcement" && record.assessed_penalty != null) {
      entry.assessed_penalty += record.assessed_penalty;
      entry.assessed_cases += 1;
    }
    if (record.system_type && !entry.system_types.includes(record.system_type)) {
      entry.system_types.push(record.system_type);
    }
    if (record.state && !entry.states.includes(record.state)) entry.states.push(record.state);
    if (record.region && !entry.regions.includes(record.region)) entry.regions.push(record.region);
  }

  return [...grouped.values()]
    .map((entry) => {
      const name = [...entry.names.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
      return {
        opid: entry.opid,
        operator_name: name ?? entry.operator_name,
        enforcement_count: entry.enforcement_count,
        incident_count: entry.incident_count,
        record_count: entry.record_count,
        proposed_penalty: entry.proposed_penalty,
        assessed_penalty: entry.assessed_penalty,
        assessed_cases: entry.assessed_cases,
        system_types: entry.system_types.sort(),
        states: entry.states.sort(),
        regions: entry.regions.sort(),
        latest_date: entry.latest_date,
      };
    })
    .sort((a, b) => {
      if (b.record_count !== a.record_count) return b.record_count - a.record_count;
      if (b.proposed_penalty !== a.proposed_penalty) return b.proposed_penalty - a.proposed_penalty;
      return a.operator_name.localeCompare(b.operator_name);
    });
}

export function sectionSlug(section: string): string {
  return sectionSlugFromCfr(section);
}

export function cfrPart(section: string): string {
  const match = section.match(/^(\d+)/);
  return match?.[1] ?? "other";
}

export const CFR_PART_LABELS: Record<string, string> = {
  "190": "Part 190 · Pipeline safety programs & rulemaking procedures",
  "191": "Part 191 · Annual, incident, and other reporting",
  "192": "Part 192 · Transportation of natural and other gas by pipeline",
  "193": "Part 193 · Liquefied natural gas facilities",
  "194": "Part 194 · Response plans for onshore oil pipelines",
  "195": "Part 195 · Transportation of hazardous liquids by pipeline",
};

export function buildCfrIndex(records: PhmsaRecord[]): CfrSectionSummary[] {
  const grouped = new Map<string, { count: number; proposed: number; assessed: number; assessedCases: number; operators: Set<string> }>();
  for (const record of records) {
    if (record.record_type !== "enforcement") continue;
    const seen = new Set<string>();
    for (const raw of record.cfr_sections) {
      const section = normalizeCfrSection(raw);
      if (!section || seen.has(section)) continue;
      seen.add(section);
      let entry = grouped.get(section);
      if (!entry) {
        entry = { count: 0, proposed: 0, assessed: 0, assessedCases: 0, operators: new Set() };
        grouped.set(section, entry);
      }
      entry.count += 1;
      entry.operators.add(record.opid);
      if (record.proposed_penalty != null) entry.proposed += record.proposed_penalty;
      if (record.assessed_penalty != null) {
        entry.assessed += record.assessed_penalty;
        entry.assessedCases += 1;
      }
    }
  }

  return [...grouped.entries()]
    .map(([section, entry]) => ({
      section,
      part: cfrPart(section),
      slug: sectionSlug(section),
      count: entry.count,
      proposed_penalty: entry.proposed,
      assessed_penalty: entry.assessed,
      assessed_cases: entry.assessedCases,
      operator_count: entry.operators.size,
    }))
    .sort((a, b) => b.count - a.count || a.section.localeCompare(b.section, undefined, { numeric: true }));
}

export function findCfrSection(index: CfrSectionSummary[], param: string): CfrSectionSummary | undefined {
  const decoded = safeDecode(param).trim();
  const lowered = decoded.toLowerCase();
  const canonical = sectionSlug(decoded);
  const normalized = normalizeCfrSection(decoded);
  return index.find(
    (entry) =>
      entry.section === decoded ||
      entry.section.toLowerCase() === lowered ||
      entry.slug === lowered ||
      entry.slug === canonical ||
      normalizeCfrSection(entry.section) === normalized,
  );
}

export function recordsForOperator(records: PhmsaRecord[], opid: string): PhmsaRecord[] {
  return records.filter((record) => record.opid === opid).sort(compareRecordsByDate);
}

export function recordsCiting(records: PhmsaRecord[], section: string): PhmsaRecord[] {
  const clean = normalizeCfrSection(section);
  const slug = sectionSlug(section);
  return records
    .filter(
      (record) =>
        record.record_type === "enforcement" &&
        record.cfr_sections.some((item) => normalizeCfrSection(item) === clean || sectionSlug(item) === slug),
    )
    .sort(compareRecordsByDate);
}

export function recordHref(record: PhmsaRecord): string {
  return `/records/${encodeURIComponent(record.case_or_report_id)}`;
}

export function operatorHref(opid: string): string {
  return `/operators/${encodeURIComponent(opid)}`;
}

export { cfrHref };
