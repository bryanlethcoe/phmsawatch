import type { RelatedIncidentReport } from "@/lib/incident-links";

export const SYSTEM_TYPES = [
  "Gas Transmission & Gathering",
  "Hazardous Liquid",
  "Gas Distribution",
  "LNG",
] as const;

export type SystemType = (typeof SYSTEM_TYPES)[number];
export type PhmsaRecordType = "enforcement" | "incident";
export type RecordType = PhmsaRecordType | "nrc";

/** One non-text PDF posted on a PHMSA enforcement case page. */
export interface EnforcementDocument {
  label: string;
  url: string;
}

export interface PhmsaRecord {
  opid: string;
  operator_name: string;
  system_type: string | null;
  pipeline_type_raw: string | null;
  state: string | null;
  region: string | null;
  record_type: PhmsaRecordType;
  case_or_report_id: string;
  case_type: string | null;
  how_discovered: string | null;
  date: string | null;
  closed_date: string | null;
  latest_order_type: string | null;
  latest_order_date: string | null;
  title: string;
  summary: string;
  /** Operator narrative from the PHMSA incident or accident filing. Omitted from list queries. */
  narrative?: string | null;
  violation_categories: string[];
  cfr_sections: string[];
  notice_actions: string | null;
  cause: string | null;
  subcause: string | null;
  commodity: string | null;
  city: string | null;
  facility_name: string | null;
  proposed_penalty: number | null;
  assessed_penalty: number | null;
  collected_penalty: number | null;
  /** Latest PHMSA order type that resolved the penalty, when the import supplied it. */
  resolution_type?: string | null;
  resolution_date?: string | null;
  penalty_withdrawn_date?: string | null;
  /** Cleaned reasons from Basis_for_penalty_reduction. Undefined means the import omitted the field. */
  penalty_reduction_basis?: string[] | null;
  status: string | null;
  source_url: string | null;
  source_page: string | null;
  data_as_of: string | null;
  fatalities: number | null;
  injuries: number | null;
  /** As-reported nominal property damage from the incident filing. Not a civil penalty. */
  property_damage: number | null;
  /** Current-dollar property damage. Stored when the import supplies it. Not displayed. */
  property_damage_current?: number | null;
  /**
   * WMS activity id from the PHMSA enforcement export, such as 23-264189.
   * Undefined means this import omitted the field. A join key for FOIA packages. Not displayed.
   */
  wms_activity_id?: string | null;
  /** Cached direct PDF. Absent on seed rows and on records not yet checked. */
  pdf_url?: string | null;
  pdf_documents?: EnforcementDocument[];
  /**
   * NRC report numbers taken from NRC_RPT_NUM and ADDITIONAL_NRC_REPORT_NUMBERS.
   * Undefined means this import did not include the fields. An empty array means
   * the fields were present and held no report number.
   */
  nrc_report_numbers?: string[] | null;
  /**
   * Incident filings cited by an enforcement case, from PHMSA Report_Number.
   * Undefined means the import did not include the field. An empty array means
   * the case cites no incident report.
   */
  related_incident_reports?: RelatedIncidentReport[] | null;
}

export interface NrcMaterial {
  name: string | null;
  chris_code: string | null;
  amount: string | null;
  unit: string | null;
  reached_water: string | null;
  amount_in_water: string | null;
  amount_in_water_unit: string | null;
}

/** One oil-and-gas NRC initial notification. Caller and reporter contacts are never stored. */
export interface NrcReport {
  seqnos: string;
  received_at: string | null;
  received_on: string | null;
  call_type: string | null;
  responsible_company: string | null;
  responsible_org_type: string | null;
  company_key: string | null;
  incident_type: string | null;
  incident_cause: string | null;
  incident_datetime: string | null;
  incident_dtg: string | null;
  description: string | null;
  city: string | null;
  state: string | null;
  county: string | null;
  latitude: number | null;
  longitude: number | null;
  potential: boolean;
  offshore: string | null;
  fire_involved: string | null;
  any_evacuations: string | null;
  number_evacuated: number | null;
  any_injuries: string | null;
  number_injured: number | null;
  any_fatalities: string | null;
  number_fatalities: number | null;
  federal_agencies: string | null;
  pipeline_type: string | null;
  dot_regulated: string | null;
  fixed_object_types: string[];
  platform_rig_name: string | null;
  platform_letter: string | null;
  location_area: string | null;
  location_block: string | null;
  ocsg_number: string | null;
  ocsp_number: string | null;
  materials: NrcMaterial[];
  match_reasons: string[];
  source_year: number | null;
  source_url: string | null;
  data_as_of: string | null;
  content_hash: string;
}

export interface SeedMeta {
  generated?: string;
  source?: string;
  enforcement_source?: string;
  incident_source?: string;
  enforcement_count?: number;
  incident_count?: number;
  operators_with_both?: number;
  note?: string;
}

export interface SeedFile {
  meta: SeedMeta;
  records: PhmsaRecord[];
}

export interface SearchFilters {
  q: string;
  recordType: "all" | RecordType;
  systemType: string;
  cfr: string;
  location: string;
  /** Four-digit event year, or empty for every year. */
  year: string;
  /** Enforcement cases that cite an incident, and the incidents they cite. */
  linked: boolean;
  /** Company-family slug. Empty means every operator. */
  company: string;
}

export interface OperatorSummary {
  opid: string;
  operator_name: string;
  enforcement_count: number;
  incident_count: number;
  record_count: number;
  proposed_penalty: number;
  /** Sum of real assessed amounts for this operator. Null assessments are not counted as zero. */
  assessed_penalty: number;
  assessed_cases: number;
  system_types: string[];
  states: string[];
  regions: string[];
  latest_date: string | null;
}

export interface CfrSectionSummary {
  section: string;
  part: string;
  slug: string;
  count: number;
  proposed_penalty: number;
  /** Sum of real assessed amounts on the cases in this section total. */
  assessed_penalty: number;
  assessed_cases: number;
  operator_count: number;
}

export interface DatasetSummary {
  total: number;
  enforcement: number;
  incident: number;
  nrc: number;
  operators: number;
  proposed_penalty: number;
  /** Sum of assessed_penalty on enforcement cases. Null means not assessed and is excluded. Department of Justice settlements are not included. */
  assessed_penalty: number;
  assessed_cases: number;
  /** Earliest event year among cases with a real assessed amount. */
  assessed_since: number | null;
  /** Sum of incident property_damage. Enforcement rows are not included. */
  property_damage: number;
  /** Incident filings in this total that reported a property damage amount. */
  property_damage_incidents: number;
}

export interface SponsorWeek {
  id: string;
  sponsor_slug: string;
  sponsor_name: string;
  tagline: string | null;
  target_url: string;
  week_start: string;
  week_end: string | null;
  active: boolean;
}

export interface LiveStats {
  pageviews: number;
  subscribers: number;
  records: number;
  operators: number;
}

export interface AdminStats {
  entries: {
    enforcement: number;
    incident: number;
    nrc: number;
    lng: number;
    total: number;
    operators: number;
  };
  pending_submissions: number;
  signups: number;
  pageviews: {
    days_7: number;
    days_30: number;
    all_time: number;
  };
  visitor_attribution: VisitorAttribution;
  sponsor_weeks: number;
  sponsor_clicks: number;
  recent_errors: number;
  generated_at: string;
}

export interface VisitorAttributionWindow {
  human: number;
  bot: number;
  unclassified: number;
  countries: { country: string; views: number }[];
  regions: { country: string; region: string; views: number }[];
  referrers: { referrer: string; views: number }[];
}

export interface VisitorAttribution {
  schema_ready: boolean;
  days_7: VisitorAttributionWindow;
  days_30: VisitorAttributionWindow;
}
