import { NextResponse } from "next/server";
import { json } from "@/lib/api";
import { isPhmsaPdfUrl, phmsaCasePageUrl, resolveEnforcementPdf } from "@/lib/enforcement-pdf";
import { safeDecode } from "@/lib/format";

const CPF_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{1,63}$/;

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ cpf: string }> }) {
  const { cpf: raw } = await context.params;
  const cpf = safeDecode(raw).trim();
  if (!CPF_RE.test(cpf)) return json({ error: "Invalid case number." }, 400);

  const redirect = new URL(request.url).searchParams.get("redirect") === "1";
  const result = await resolveEnforcementPdf(cpf);
  if (redirect) {
    const target = isPhmsaPdfUrl(result.pdfUrl) ? result.pdfUrl : phmsaCasePageUrl(cpf);
    return NextResponse.redirect(target, { status: 302, headers: { "cache-control": "no-store" } });
  }

  return json({
    cpf: result.cpf,
    pdfUrl: result.pdfUrl,
    documents: result.documents,
    casePageUrl: result.casePageUrl,
  });
}
