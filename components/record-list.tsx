import Link from "next/link";
import { formatDate, formatMoney, recordTypeLabel } from "@/lib/format";
import { recordHref } from "@/lib/records";
import type { PhmsaRecord } from "@/lib/types";

export function RecordList({ records, empty = "No filings match." }: { records: PhmsaRecord[]; empty?: string }) {
  if (records.length === 0) {
    return <p className="note">{empty}</p>;
  }

  return (
    <ol className="docket">
      {records.map((record) => {
        const place = [record.city, record.state].filter(Boolean).join(", ");
        const where = record.record_type === "enforcement" ? record.region : place || record.state;
        const penalty =
          record.record_type === "enforcement" && record.proposed_penalty != null
            ? formatMoney(record.proposed_penalty)
            : record.record_type === "incident" && record.property_damage != null
              ? `${formatMoney(record.property_damage)} damage`
              : null;
        return (
          <li key={record.case_or_report_id}>
            <Link href={recordHref(record)} className={`docket-row ${record.record_type}`}>
              <div className="docket-kicker">
                <span>
                  {recordTypeLabel(record.record_type)}
                  {record.case_type ? ` · ${record.case_type}` : record.cause ? ` · ${record.cause}` : ""}
                </span>
                <time dateTime={record.date ?? undefined}>{formatDate(record.date)}</time>
              </div>
              <div className="docket-title">{record.title}</div>
              <div className="docket-meta">
                <span className="mono">{record.case_or_report_id}</span>
                {" · "}
                {record.system_type ?? "System not listed"}
                {where ? ` · ${where}` : ""}
                {record.status ? ` · ${record.status}` : ""}
                {penalty ? ` · ${penalty}` : ""}
                {" · "}
                <span>OpID {record.opid}</span>
              </div>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
