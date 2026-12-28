import type { Metadata } from "next";
import { FailureReportBrowser } from "@/components/failure-report-browser";
import { SiteLink } from "@/components/site-link";
import { failureReports } from "@/lib/failure-report-catalog";
import { FAILURE_REPORT_LISTING_URL } from "@/lib/failure-reports";
import { formatDate, formatNumber } from "@/lib/format";

const failureDates = failureReports.map((report) => report.failureDate).sort();
const earliest = failureDates[0];
const latest = failureDates[failureDates.length - 1];
const enforcementReports = failureReports.filter((report) => report.enforcementIds.length > 0).length;
const incidentReports = failureReports.filter((report) => report.incidentIds.length > 0).length;
const enforcementCases = new Set(failureReports.flatMap((report) => report.enforcementIds)).size;
const incidents = new Set(failureReports.flatMap((report) => report.incidentIds)).size;
const unmatched = failureReports.filter(
  (report) => report.enforcementIds.length === 0 && report.incidentIds.length === 0,
).length;

export const metadata: Metadata = {
  title: "Failure investigation reports",
  description: `PHMSA pipeline failure investigation reports${
    earliest && latest ? `, ${formatDate(earliest)} through ${formatDate(latest)}` : ""
  }, linked to matching enforcement cases and incidents.`,
  alternates: { canonical: "/failure-reports" },
};

export default function FailureReportsPage() {
  return (
    <div className="page">
      <div className="wrap">
        <p className="kicker">PHMSA accident investigation</p>
        <h1 className="page-title">Failure investigation reports</h1>
        <p className="lede">
          PHMSA posts investigation reports for selected pipeline failures. This catalog lists{" "}
          {formatNumber(failureReports.length)} reports
          {earliest && latest ? `, covering failures from ${formatDate(earliest)} through ${formatDate(latest)}` : ""}.
        </p>
        <p className="note lede-follow">
          Each report links to PHMSA&apos;s original PDF and report page. This site does not host the files.{" "}
          {formatNumber(enforcementReports)} reports are linked to {formatNumber(enforcementCases)} enforcement cases, and{" "}
          {formatNumber(incidentReports)} reports are linked to {formatNumber(incidents)} incidents.{" "}
          {formatNumber(unmatched)} reports have no matching filing on PHMSA Watch and remain listed here. Duplicate listing
          rows that open the same PDF are combined. Listing rows whose PHMSA link opens a report about a different failure
          are omitted.
        </p>
        <FailureReportBrowser reports={failureReports} />
        <p className="source-line">
          Source:{" "}
          <SiteLink href={FAILURE_REPORT_LISTING_URL}>PHMSA pipeline failure investigation reports</SiteLink>
        </p>
      </div>
    </div>
  );
}
