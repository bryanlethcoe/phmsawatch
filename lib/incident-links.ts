/**
 * Official PHMSA link between an enforcement case and an incident filing.
 * The only join is Report_Number on the enforcement export (and the same
 * number on the case page). Operator and date are not used.
 *
 * This module stays free of filesystem and database access so client components
 * can import the parser through lib/records.ts.
 */
export interface RelatedIncidentReport {
  /** Incident id used on this site, such as HL-20260243. */
  report_id: string;
  /** Label from the enforcement export, such as Hazardous Liquid. */
  system_label: string;
  /** Bare report number, such as 20260243. */
  report_number: string;
  /** Official 30-day report PDF, when the case page provides one. */
  pdf_url?: string | null;
  incident_date?: string | null;
  state?: string | null;
}

const SYSTEM_PREFIX: Record<string, string> = {
  "hazardous liquid": "HL",
  "gas transmission and gathering": "GT",
  "gas transmission & gathering": "GT",
  "gas distribution": "GD",
  "liquefied natural gas": "LNG",
  lng: "LNG",
  hl: "HL",
  gt: "GT",
  gtgg: "GT",
  gd: "GD",
};

export function incidentReportId(systemLabel: string, reportNumber: string): string | null {
  const prefix = SYSTEM_PREFIX[systemLabel.trim().toLowerCase()];
  const digits = reportNumber.trim();
  if (!prefix || !/^\d{6,10}$/.test(digits)) return null;
  return `${prefix}-${digits}`;
}

/** Parse the export's Report_Number cell. Blank text is an empty list, not a guess. */
export function parseReportNumberField(raw: string | null | undefined): RelatedIncidentReport[] {
  const text = (raw ?? "").trim();
  if (!text) return [];
  const reports: RelatedIncidentReport[] = [];
  const seen = new Set<string>();
  for (const piece of text.split(",")) {
    const match = piece.trim().match(/^(.+?)\s+-\s+(\d{6,10})$/);
    if (!match) continue;
    const systemLabel = match[1].trim();
    const reportNumber = match[2];
    const reportId = incidentReportId(systemLabel, reportNumber);
    if (!reportId || seen.has(reportId)) continue;
    seen.add(reportId);
    reports.push({ report_id: reportId, system_label: systemLabel, report_number: reportNumber });
  }
  return reports;
}

export function relatedReportsProvided(input: object): boolean {
  return "related_incident_reports" in input || "report_number" in input || "Report_Number" in input;
}

export function parseRelatedIncidentReports(input: Record<string, unknown>): RelatedIncidentReport[] {
  if (Array.isArray(input.related_incident_reports)) {
    return normalizeReportList(input.related_incident_reports);
  }
  const reportType = text(input.report_type ?? input.Report_Type);
  if (reportType && reportType.toLowerCase() !== "incident report") return [];
  return parseReportNumberField(text(input.report_number ?? input.Report_Number));
}

export function isOfficialIncidentPdf(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "portal.phmsa.dot.gov" && url.pathname.includes("/PDFGenerator/getPublicReport/");
  } catch {
    return false;
  }
}

function normalizeReportList(value: unknown[]): RelatedIncidentReport[] {
  const reports: RelatedIncidentReport[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    const report = normalizeReport(item);
    if (!report || seen.has(report.report_id)) continue;
    seen.add(report.report_id);
    reports.push(report);
  }
  return reports;
}

function normalizeReport(item: unknown): RelatedIncidentReport | null {
  if (typeof item === "string") return parseReportNumberField(item)[0] ?? null;
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  const row = item as Record<string, unknown>;
  const systemLabel = text(row.system_label ?? row.system);
  const reportNumber = text(row.report_number ?? row.reportNumber);
  if (!systemLabel || !reportNumber) return null;
  const reportId = incidentReportId(systemLabel, reportNumber);
  if (!reportId) return null;
  const pdf = text(row.pdf_url);
  const date = text(row.incident_date);
  return {
    report_id: reportId,
    system_label: systemLabel,
    report_number: reportNumber.replace(/\D/g, ""),
    pdf_url: isOfficialIncidentPdf(pdf) ? pdf : null,
    incident_date: date && /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : null,
    state: text(row.state),
  };
}

function text(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(Math.trunc(value));
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}
