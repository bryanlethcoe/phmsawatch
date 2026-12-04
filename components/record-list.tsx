import Link from "next/link";
import { EnforcementPdfLink } from "@/components/pdf-link";
import { formatDate, formatMoney, recordTypeLabel } from "@/lib/format";
import type { DocketRecord } from "@/lib/docket";
import { displayedRelatedReports } from "@/lib/enforcement-link-data";
import { linkedIncidentIdSet } from "@/lib/incident-link-read";
import { isNrcReport, nrcHref, nrcTitle } from "@/lib/nrc-display";
import { recordHref } from "@/lib/records";
import type { NrcReport, PhmsaRecord } from "@/lib/types";

export async function RecordList({ records, empty = "No filings match." }: { records: DocketRecord[]; empty?: string }) {
  if (records.length === 0) {
    return <p className="note">{empty}</p>;
  }
  const citedIncidents = await linkedIncidentIdSet();

  return (
    <ol className="docket">
      {records.map((record) =>
        isNrcReport(record) ? (
          <NrcCard key={`nrc-${record.seqnos}`} record={record} />
        ) : (
          <PhmsaCard key={record.case_or_report_id} record={record} citedIncidents={citedIncidents} />
        ),
      )}
    </ol>
  );
}

function PhmsaCard({ record, citedIncidents }: { record: PhmsaRecord; citedIncidents: Set<string> }) {
  const linked =
    record.record_type === "enforcement"
      ? displayedRelatedReports(record).length > 0
      : citedIncidents.has(record.case_or_report_id);
  const place = [record.city, record.state].filter(Boolean).join(", ");
  const where = record.record_type === "enforcement" ? record.region : place || record.state;
  const penalty =
    record.record_type === "enforcement" && record.proposed_penalty != null
      ? formatMoney(record.proposed_penalty)
      : record.record_type === "incident" && record.property_damage != null
        ? `${formatMoney(record.property_damage)} damage`
        : null;
  return (
    <li className={`docket-card ${record.record_type}`}>
      <div className="docket-kicker">
        <span>
          {recordTypeLabel(record.record_type)}
          {record.case_type ? ` · ${record.case_type}` : record.cause ? ` · ${record.cause}` : ""}
        </span>
        <time dateTime={record.date ?? undefined}>{formatDate(record.date)}</time>
      </div>
      <div className="docket-title">
        <Link href={recordHref(record)}>{record.title}</Link>
      </div>
      <div className="docket-meta">
        <span className="mono">{record.case_or_report_id}</span>
        {record.record_type === "enforcement" ? <EnforcementPdfLink cpf={record.case_or_report_id} pdfUrl={record.pdf_url} /> : null}
        {" · "}
        {record.system_type ?? "System not listed"}
        {where ? ` · ${where}` : ""}
        {record.status ? ` · ${record.status}` : ""}
        {penalty ? ` · ${penalty}` : ""}
        {" · "}
        <span>OpID {record.opid}</span>
        {linked ? <span className="link-badge">{record.record_type === "enforcement" ? "Linked incident" : "Linked case"}</span> : null}
      </div>
    </li>
  );
}

function NrcCard({ record }: { record: NrcReport }) {
  const place = [record.city, record.state].filter(Boolean).join(", ");
  return (
    <li className="docket-card nrc">
      <div className="docket-kicker">
        <span>
          {recordTypeLabel("nrc")}
          {record.incident_type ? ` · ${record.incident_type}` : ""}
          {record.potential ? " · Potential release" : ""}
        </span>
        <time dateTime={record.received_on ?? undefined}>{formatDate(record.received_on)}</time>
      </div>
      <div className="docket-title">
        <Link href={nrcHref(record.seqnos)}>{nrcTitle(record)}</Link>
      </div>
      <div className="docket-meta">
        <span className="mono">NRC {record.seqnos}</span>
        {" · "}
        {record.responsible_company ?? "Company not named"}
        {place ? ` · ${place}` : ""}
        {" · Unverified initial report"}
      </div>
    </li>
  );
}
