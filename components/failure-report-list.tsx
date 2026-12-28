import Link from "next/link";
import { SiteLink } from "@/components/site-link";
import { FAILURE_REPORTS_PATH, type FailureReport } from "@/lib/failure-reports";
import { formatDate } from "@/lib/format";

export function FailureReportList({ reports }: { reports: readonly FailureReport[] }) {
  if (reports.length === 0) return null;
  return (
    <section className="documents" aria-labelledby="failure-reports">
      <h2 id="failure-reports">PHMSA failure investigation reports</h2>
      <ul className="doc-list">
        {reports.map((report) => (
          <li key={report.id}>
            <SiteLink href={report.pdfUrl}>
              {report.title} PDF ↗
            </SiteLink>
            <p className="note">
              Failed {formatDate(report.failureDate)}
              {report.state ? ` · ${report.state}` : ""}
              {report.pdfSize ? ` · ${report.pdfSize}` : ""}
              {" · "}
              <SiteLink href={report.reportPageUrl}>PHMSA report page</SiteLink>
            </p>
            {report.notes.map((note) => (
              <p key={note} className="note">
                {note}
              </p>
            ))}
          </li>
        ))}
      </ul>
      <p className="note">
        Source: PHMSA pipeline failure investigation reports.{" "}
        <Link href={FAILURE_REPORTS_PATH}>All failure investigation reports</Link>
      </p>
    </section>
  );
}
