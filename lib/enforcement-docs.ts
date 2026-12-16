import { canQueryDatabase, ensureSchemaOnce, query } from "@/lib/db";
import { isPhmsaPdfUrl, nopvDocumentLabel, phmsaCasePageUrl } from "@/lib/enforcement-pdf";
import { remember } from "@/lib/public-cache";
import type { EnforcementDocument } from "@/lib/types";

export interface CachedEnforcementDocuments {
  pdfUrl: string | null;
  documents: EnforcementDocument[];
  casePageUrl: string;
}

/**
 * Read the stored PHMSA PDF list. The record page must not refresh it:
 * a live PHMSA fetch opts the page out of static rendering, and saving the
 * result writes during render. A missing PDF is filled by the PDF route.
 */
export async function cachedEnforcementDocuments(cpf: string): Promise<CachedEnforcementDocuments> {
  const casePageUrl = phmsaCasePageUrl(cpf);
  if (!canQueryDatabase()) return { pdfUrl: null, documents: [], casePageUrl };
  try {
    const hit = await remember(["enforcement-docs-v1", cpf], () => loadEnforcementDocuments(cpf));
    return { ...hit, casePageUrl };
  } catch (error) {
    console.error("[phmsawatch] enforcement docs", error instanceof Error ? error.message : error);
    return { pdfUrl: null, documents: [], casePageUrl };
  }
}

async function loadEnforcementDocuments(cpf: string): Promise<Pick<CachedEnforcementDocuments, "pdfUrl" | "documents">> {
  await ensureSchemaOnce();
  const rows = await query<{ pdf_url: string | null; pdf_documents: unknown }>(
    `SELECT pdf_url, pdf_documents FROM entries WHERE case_or_report_id = $1`,
    [cpf],
  );
  const row = rows[0];
  if (!row) return { pdfUrl: null, documents: [] };
  return {
    pdfUrl: isPhmsaPdfUrl(row.pdf_url) ? row.pdf_url : null,
    documents: presentDocuments(cpf, row.pdf_documents),
  };
}

function presentDocuments(cpf: string, value: unknown): EnforcementDocument[] {
  if (!Array.isArray(value)) return [];
  const documents: EnforcementDocument[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const label = "label" in item && typeof item.label === "string" ? item.label.trim() : "";
    const url = "url" in item && typeof item.url === "string" ? item.url.trim() : "";
    if (!label || !isPhmsaPdfUrl(url) || /_text\.pdf$/i.test(url)) continue;
    documents.push({ label: /nopv$/i.test(cpf) ? (nopvDocumentLabel(label) ?? label) : label, url });
  }
  return documents;
}
