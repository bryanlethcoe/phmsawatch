import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { getDataset } from "@/lib/data";
import { formatDate, formatMoney, formatNumber, isHttpUrl, recordTypeLabel, safeDecode } from "@/lib/format";
import { cfrHref, operatorHref } from "@/lib/records";
import type { PhmsaRecord } from "@/lib/types";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const dataset = await getDataset();
  const record = dataset.records.find((item) => item.case_or_report_id === safeDecode(id));
  if (!record) return { title: "Record not found" };
  return {
    title: record.title,
    description: record.summary.slice(0, 180),
    alternates: { canonical: `/records/${encodeURIComponent(record.case_or_report_id)}` },
  };
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  if (children == null || children === "" || children === false) return null;
  return (
    <div>
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export default async function RecordPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const dataset = await getDataset();
  const record = dataset.records.find((item) => item.case_or_report_id === safeDecode(id));
  if (!record) notFound();

  return (
    <div className="page">
      <div className="wrap" style={{ maxWidth: "860px" }}>
        <p className="crumbs">
          <Link href="/">Filings</Link>
          {" / "}
          <span className="mono">{record.case_or_report_id}</span>
        </p>
        <p className="kicker">
          {recordTypeLabel(record.record_type)}
          {record.case_type ? ` · ${record.case_type}` : ""}
          {record.status ? ` · ${record.status}` : ""}
        </p>
        <h1 className="page-title">{record.title}</h1>
        <p className="lede" style={{ fontFamily: "var(--font-newsreader), Georgia, serif", color: "var(--color-ink)" }}>
          {record.summary}
        </p>

        <dl className="facts">
          <Fact term="Case or report number">
            <span className="mono">{record.case_or_report_id}</span>
          </Fact>
          <Fact term="Date">
            <time dateTime={record.date ?? undefined}>{formatDate(record.date)}</time>
          </Fact>
          <Fact term="Operator">
            <Link href={operatorHref(record.opid)}>{record.operator_name}</Link>
            <span className="mono"> · OpID {record.opid}</span>
          </Fact>
          <Fact term="System">{record.system_type}</Fact>
          <Fact term="Pipeline type">{record.pipeline_type_raw}</Fact>
          <Fact term="State">{record.state}</Fact>
          <Fact term="Region">{record.region}</Fact>
          <Fact term="City">{record.city}</Fact>
          <Fact term="Facility">{record.facility_name}</Fact>
          <Fact term="How discovered">{record.how_discovered}</Fact>
          <Fact term="Notice actions">{record.notice_actions}</Fact>
          <Fact term="Latest order">
            {record.latest_order_type
              ? `${record.latest_order_type}${record.latest_order_date ? ` · ${formatDate(record.latest_order_date)}` : ""}`
              : null}
          </Fact>
          <Fact term="Closed">{record.closed_date ? formatDate(record.closed_date) : null}</Fact>
          <Fact term="Proposed penalty">{record.proposed_penalty != null ? formatMoney(record.proposed_penalty) : null}</Fact>
          <Fact term="Assessed penalty">{record.assessed_penalty != null ? formatMoney(record.assessed_penalty) : null}</Fact>
          <Fact term="Collected penalty">{record.collected_penalty != null ? formatMoney(record.collected_penalty) : null}</Fact>
          <Fact term="Cause">{record.cause}</Fact>
          <Fact term="Subcause">{record.subcause}</Fact>
          <Fact term="Commodity">{record.commodity}</Fact>
          <Fact term="Fatalities">{record.record_type === "incident" ? formatNumber(record.fatalities ?? 0) : null}</Fact>
          <Fact term="Injuries">{record.record_type === "incident" ? formatNumber(record.injuries ?? 0) : null}</Fact>
          <Fact term="Property damage">
            {record.record_type === "incident" && record.property_damage != null ? formatMoney(record.property_damage) : null}
          </Fact>
          <Fact term="Data as of">{record.data_as_of}</Fact>
        </dl>

        {record.violation_categories.length > 0 ? (
          <div style={{ marginTop: "1.2rem" }}>
            <p className="kicker">Violation categories</p>
            <ul className="chips">
              {record.violation_categories.map((category) => (
                <li key={category}>
                  <span className="chip">{category}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {record.cfr_sections.length > 0 ? (
          <div style={{ marginTop: "1.1rem" }}>
            <p className="kicker">Cited 49 CFR sections</p>
            <ul className="chips">
              {record.cfr_sections.map((section) => (
                <li key={section}>
                  <Link href={cfrHref(section)}>§{section}</Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <p className="source-line">
          {isHttpUrl(record.source_url) ? (
            <a href={record.source_url ?? undefined} rel="noopener noreferrer">
              Official PHMSA source
            </a>
          ) : (
            "Official source not listed"
          )}
          {isHttpUrl(record.source_page) && record.source_page !== record.source_url ? (
            <>
              {" · "}
              <a href={record.source_page ?? undefined} rel="noopener noreferrer">
                Source page
              </a>
            </>
          ) : null}
        </p>
        <Related record={record} />
      </div>
    </div>
  );
}

function Related({ record }: { record: PhmsaRecord }) {
  return (
    <p className="note" style={{ marginTop: "0.8rem" }}>
      <Link href={operatorHref(record.opid)}>All filings for {record.operator_name}</Link>
      {record.record_type === "incident" ? " · Incident narratives and contact fields are not republished here." : null}
    </p>
  );
}
