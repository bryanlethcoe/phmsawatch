import type { ReactNode } from "react";
import { SiteLink } from "@/components/site-link";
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
    <SiteLink className="pdf-link" href={enforcementPdfHref(cpf, pdfUrl)}>
      {children}
    </SiteLink>
  );
}
