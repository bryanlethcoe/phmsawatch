import type { ReactNode } from "react";
import { enforcementPdfHref } from "@/lib/enforcement-pdf";

export function EnforcementPdfLink({
  cpf,
  pdfUrl,
  children = "PDF ↗",
}: {
  cpf: string;
  pdfUrl?: string | null;
  children?: ReactNode;
}) {
  return (
    <a className="pdf-link" href={enforcementPdfHref(cpf, pdfUrl)} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}
