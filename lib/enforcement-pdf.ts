import { canQueryDatabase, ensureSchemaOnce, logError, query } from "@/lib/db";
import { standardizePdfDisplayLabel } from "@/lib/enforcement-pdf-labels";
import { stripZeroWidth } from "@/lib/text-normalize";
import type { EnforcementDocument } from "@/lib/types";

const PHMSA_ORIGIN = "https://primis.phmsa.dot.gov";
const CASE_PAGE = `${PHMSA_ORIGIN}/enforcement-data/case/`;
const DOCUMENT_PREFIX = "/enforcement-documents/";
const FETCH_TIMEOUT_MS = 8_000;
const RECHECK_NULL_MS = 7 * 24 * 60 * 60 * 1000;
const PDF_URL_PATTERN = /https:\/\/primis\.phmsa\.dot\.gov\/enforcement-documents\/[^"'<>]+?\.pdf/gi;

const LABEL_ALIASES: Record<string, string> = {
  pcp: "Proposed Civil Penalty",
  pco: "Proposed Compliance Order",
  "pcp pco": "Proposed Civil Penalty and Compliance Order",
  nopv: "Notice of Probable Violation",
  noa: "Notice of Amendment",
  nopso: "Notice of Proposed Safety Order",
  cao: "Corrective Action Order",
  wl: "Warning Letter",
};

const NOPV_BOTH = "Notice of Probable Violation, Proposed Civil Penalty and Proposed Compliance Order";
const NOPV_PENALTY = "Notice of Probable Violation and Proposed Civil Penalty";
const NOPV_ORDER = "Notice of Probable Violation and Proposed Compliance Order";
const NOPV_ALONE = "Notice of Probable Violation";

const NOPV_DOCUMENT_LABELS: Record<string, string> = {
  "pcp pco": NOPV_BOTH,
  "proposed civil penalty and proposed compliance order": NOPV_BOTH,
  "proposed civil penalty and compliance order": NOPV_BOTH,
  [NOPV_BOTH.toLowerCase()]: NOPV_BOTH,
  pcp: NOPV_PENALTY,
  "proposed civil penalty": NOPV_PENALTY,
  [NOPV_PENALTY.toLowerCase()]: NOPV_PENALTY,
  pco: NOPV_ORDER,
  "proposed compliance order": NOPV_ORDER,
  [NOPV_ORDER.toLowerCase()]: NOPV_ORDER,
  nopv: NOPV_ALONE,
  [NOPV_ALONE.toLowerCase()]: NOPV_ALONE,
};

/** NOPV notice titles. Other documents, including responses and later orders, return null. */
export function nopvDocumentLabel(kindOrLabel: string): string | null {
  const key = stripZeroWidth(kindOrLabel).toLowerCase().replace(/\s+/g, " ").trim();
  return NOPV_DOCUMENT_LABELS[key] ?? null;
}

export { standardizePdfDisplayLabel } from "@/lib/enforcement-pdf-labels";

const ORDER_OR_NOTICE =
  /final order|consent order|consent agreement|corrective action|safety order|warning letter|\bwarning\b|notice of|closure letter|civil penalty|compliance order|\bnotice\b|\border\b|\bnopv\b|\bnoa\b|\bnopso\b|\bcao\b|\bpco\b|\bpcp\b/i;

export interface EnforcementPdfResult {
  cpf: string;
  pdfUrl: string | null;
  documents: EnforcementDocument[];
  casePageUrl: string;
}

interface ParsedPdf extends EnforcementDocument {
  stamp: number;
  index: number;
  kind: string;
}

export function phmsaCasePageUrl(cpf: string): string {
  return `${CASE_PAGE}${encodeURIComponent(cpf)}`;
}

export function isPhmsaPdfUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname === "primis.phmsa.dot.gov" &&
      decodePath(url.pathname).toLowerCase().startsWith(DOCUMENT_PREFIX) &&
      url.pathname.toLowerCase().endsWith(".pdf")
    );
  } catch {
    return false;
  }
}

export function enforcementPdfHref(cpf: string, pdfUrl?: string | null): string {
  if (isPhmsaPdfUrl(pdfUrl)) return pdfUrl;
  return `/api/enforcement-pdf/${encodeURIComponent(cpf)}?redirect=1`;
}

export function encodePhmsaPdfUrl(raw: string): string | null {
  const cleaned = raw.replace(/&amp;/gi, "&").replace(/\s+/g, " ").trim();
  let url: URL;
  try {
    url = new URL(cleaned.replace(/ /g, "%20"));
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== "primis.phmsa.dot.gov") return null;
  const decoded = decodePath(url.pathname);
  if (!decoded.toLowerCase().startsWith(DOCUMENT_PREFIX) || !decoded.toLowerCase().endsWith(".pdf")) return null;
  const encodedPath = decoded
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/")
    .replace(/%28/g, "(")
    .replace(/%29/g, ")");
  return `${PHMSA_ORIGIN}${encodedPath}`;
}

/** Pull every non-`_text.pdf` for this case. The primary URL prefers the latest order or notice. */
export function parseCasePdfs(html: string, cpf: string): { pdfUrl: string | null; documents: EnforcementDocument[] } {
  const seen = new Set<string>();
  const parsed: ParsedPdf[] = [];
  PDF_URL_PATTERN.lastIndex = 0;
  for (const raw of html.match(PDF_URL_PATTERN) ?? []) {
    const url = encodePhmsaPdfUrl(raw);
    if (!url || seen.has(url) || isTextPdf(url) || !belongsToCase(url, cpf)) continue;
    seen.add(url);
    const named = labelForPdf(url, cpf);
    parsed.push({ label: named.label, url, stamp: named.stamp, index: parsed.length, kind: named.kind });
  }
  const primary = selectPrimary(parsed);
  return {
    pdfUrl: primary?.url ?? null,
    documents: parsed.map((doc) => ({ label: doc.label, url: doc.url })),
  };
}

export async function resolveEnforcementPdf(cpf: string): Promise<EnforcementPdfResult> {
  const casePageUrl = phmsaCasePageUrl(cpf);
  const cached = await readPdfCache(cpf);
  if (cached?.exists && !cached.refresh) {
    return { cpf, pdfUrl: cached.pdfUrl, documents: cached.documents, casePageUrl };
  }

  const parsed = await fetchCasePdfs(cpf);
  if (!parsed) {
    if (cached?.exists) return { cpf, pdfUrl: cached.pdfUrl, documents: cached.documents, casePageUrl };
    return { cpf, pdfUrl: null, documents: [], casePageUrl };
  }

  if (cached?.exists) {
    try {
      await query(
        `UPDATE entries
         SET pdf_url = $2, pdf_documents = $3::jsonb, pdf_checked_at = now()
         WHERE case_or_report_id = $1`,
        [cpf, parsed.pdfUrl, JSON.stringify(parsed.documents)],
      );
    } catch (error) {
      await logError("enforcement-pdf.cache", error, { cpf });
    }
  }

  return { cpf, pdfUrl: parsed.pdfUrl, documents: parsed.documents, casePageUrl };
}

function selectPrimary(docs: ParsedPdf[]): ParsedPdf | null {
  if (docs.length === 0) return null;
  const preferred = docs.filter((doc) => !isOperatorResponse(doc.kind) && ORDER_OR_NOTICE.test(doc.kind));
  const pool = preferred.length > 0 ? preferred : docs.filter((doc) => !isOperatorResponse(doc.kind));
  const candidates = pool.length > 0 ? pool : docs;
  return [...candidates].sort((a, b) => b.stamp - a.stamp || a.index - b.index)[0] ?? null;
}

function isOperatorResponse(kind: string): boolean {
  return /operator response/i.test(kind);
}

function isTextPdf(url: string): boolean {
  return /_text\.pdf$/i.test(decodePath(new URL(url).pathname));
}

function belongsToCase(url: string, cpf: string): boolean {
  const path = decodePath(new URL(url).pathname).toLowerCase();
  return path.startsWith(`${DOCUMENT_PREFIX}${cpf.toLowerCase()}/`);
}

function labelForPdf(url: string, cpf: string): { label: string; kind: string; stamp: number } {
  const file = decodePath(new URL(url).pathname).split("/").pop() ?? "Document.pdf";
  const base = file.replace(/\.pdf$/i, "");
  const prefix = `${cpf}_`;
  const rest = base.toLowerCase().startsWith(prefix.toLowerCase()) ? base.slice(prefix.length) : base;
  const dated = rest.match(/^(.*)_(\d{2})(\d{2})(\d{4})(?:_|\(|$)/);
  let kind = rest;
  let stamp = 0;
  if (dated?.[1] && dated[2] && dated[3] && dated[4]) {
    kind = dated[1];
    const month = Number(dated[2]);
    const day = Number(dated[3]);
    const year = Number(dated[4]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) stamp = Date.UTC(year, month - 1, day);
  }
  kind = stripZeroWidth(kind).replace(/_/g, " ").replace(/\s+/g, " ").trim();
  const aliased = LABEL_ALIASES[kind.toLowerCase()] ?? (kind || "Document");
  const named = /nopv$/i.test(cpf) ? (nopvDocumentLabel(kind) ?? aliased) : aliased;
  const label = standardizePdfDisplayLabel(named);
  return { label, kind, stamp };
}

export function presentPdfDocumentLabel(cpf: string, label: string): string {
  const named = /nopv$/i.test(cpf) ? (nopvDocumentLabel(label) ?? label) : label;
  return standardizePdfDisplayLabel(named);
}

function decodePath(pathname: string): string {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return pathname;
  }
}

interface CacheHit {
  exists: boolean;
  refresh: boolean;
  pdfUrl: string | null;
  documents: EnforcementDocument[];
}

async function readPdfCache(cpf: string): Promise<CacheHit | null> {
  if (!canQueryDatabase()) return null;
  try {
    await ensureSchemaOnce();
    const rows = await query<{ pdf_url: string | null; pdf_documents: unknown; pdf_checked_at: Date | string | null }>(
      `SELECT pdf_url, pdf_documents, pdf_checked_at FROM entries WHERE case_or_report_id = $1`,
      [cpf],
    );
    const row = rows[0];
    if (!row) return { exists: false, refresh: true, pdfUrl: null, documents: [] };
    const documents = documentsFromCache(row.pdf_documents).map((document) => ({
      ...document,
      label: presentPdfDocumentLabel(cpf, document.label),
    }));
    const pdfUrl = isPhmsaPdfUrl(row.pdf_url) ? row.pdf_url : null;
    return { exists: true, refresh: needsRefresh(pdfUrl, row.pdf_checked_at), pdfUrl, documents };
  } catch (error) {
    await logError("enforcement-pdf.read", error, { cpf });
    return null;
  }
}

function needsRefresh(pdfUrl: string | null, checkedAt: Date | string | null): boolean {
  const checked = checkedAt instanceof Date ? checkedAt.getTime() : checkedAt ? Date.parse(checkedAt) : Number.NaN;
  if (!Number.isFinite(checked)) return true;
  if (pdfUrl) return false;
  return Date.now() - checked > RECHECK_NULL_MS;
}

function documentsFromCache(value: unknown): EnforcementDocument[] {
  if (!Array.isArray(value)) return [];
  const documents: EnforcementDocument[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const label = "label" in item && typeof item.label === "string" ? standardizePdfDisplayLabel(item.label) : "";
    const url = "url" in item && typeof item.url === "string" ? item.url.trim() : "";
    if (!label || !isPhmsaPdfUrl(url) || isTextPdf(url)) continue;
    documents.push({ label, url });
  }
  return documents;
}

async function fetchCasePdfs(cpf: string): Promise<{ pdfUrl: string | null; documents: EnforcementDocument[] } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(phmsaCasePageUrl(cpf), {
      signal: controller.signal,
      cache: "no-store",
      redirect: "follow",
      headers: {
        accept: "text/html",
        "user-agent": "PHMSAWatch/1.0 (+https://phmsawatch.com)",
      },
    });
    if (!response.ok) return null;
    const html = await response.text();
    return parseCasePdfs(html, cpf);
  } catch (error) {
    await logError("enforcement-pdf.fetch", error, { cpf });
    return null;
  } finally {
    clearTimeout(timer);
  }
}
