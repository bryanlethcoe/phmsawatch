import { incidentReportId, isOfficialIncidentPdf, type RelatedIncidentReport } from "@/lib/incident-links";

const FETCH_TIMEOUT_MS = 8_000;
const memory = new Map<string, RelatedIncidentReport[] | null>();

/**
 * Choose the official 30-day report PDF PHMSA publishes for a case.
 * `pdmLink` carries the encoded report id PHMSA's own case page uses.
 * `pdfLink` uses a plain numeric id, which opens a blank form.
 */
export function officialCaseReportPdfUrl(pdfLink: unknown, pdmLink: unknown): string | null {
  const encoded = text(pdmLink);
  if (isOfficialIncidentPdf(encoded)) return encoded;
  const numeric = text(pdfLink);
  if (isOfficialIncidentPdf(numeric)) return numeric;
  return null;
}

/**
 * Read official 30-day report PDFs from the case page JSON.
 * The result stays in memory for this process. It is not written to the database,
 * so viewing a preview does not update production rows.
 */
export async function officialIncidentPdfs(cpf: string): Promise<RelatedIncidentReport[] | null> {
  if (memory.has(cpf)) return memory.get(cpf) ?? null;
  try {
    const response = await fetch(
      `https://primis.phmsa.dot.gov/enforcement-data/page-data/case/${encodeURIComponent(cpf)}/page-data.json`,
      { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { accept: "application/json" } },
    );
    if (!response.ok) {
      memory.set(cpf, null);
      return null;
    }
    const body = (await response.json()) as { result?: { pageContext?: { caseIncidentReports?: unknown } } };
    const reports = normalizeCaseReports(body.result?.pageContext?.caseIncidentReports);
    memory.set(cpf, reports);
    return reports;
  } catch {
    memory.set(cpf, null);
    return null;
  }
}

export async function enrichIncidentReports(cpf: string, reports: RelatedIncidentReport[]): Promise<RelatedIncidentReport[]> {
  if (reports.length === 0) return reports;
  const official = await officialIncidentPdfs(cpf);
  if (!official || official.length === 0) return reports;
  const byId = new Map(official.map((report) => [report.report_id, report]));
  return reports.map((report) => {
    const extra = byId.get(report.report_id);
    if (!extra) return report;
    return {
      ...report,
      pdf_url: extra.pdf_url ?? report.pdf_url ?? null,
      incident_date: report.incident_date ?? extra.incident_date ?? null,
      state: report.state ?? extra.state ?? null,
    };
  });
}

function normalizeCaseReports(value: unknown): RelatedIncidentReport[] {
  if (!Array.isArray(value)) return [];
  const reports: RelatedIncidentReport[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const system = text(row.systemType);
    const number = text(row.reportNumber);
    if (!system || !number) continue;
    const reportId = incidentReportId(system, number);
    if (!reportId) continue;
    const date = text(row.idate);
    reports.push({
      report_id: reportId,
      system_label: text(row.incidentReportNo)?.split(" - ")[0]?.trim() || system,
      report_number: number.replace(/\D/g, ""),
      pdf_url: officialCaseReportPdfUrl(row.pdfLink, row.pdmLink),
      incident_date: date ? date.slice(0, 10) : null,
      state: text(row.istate),
    });
  }
  return reports;
}

function text(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(Math.trunc(value));
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}
