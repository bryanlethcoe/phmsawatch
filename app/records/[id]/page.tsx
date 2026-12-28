import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { FailureReportList } from "@/components/failure-report-list";
import { FoiaReadingRoom } from "@/components/foia-reading-room";
import { NewsletterPrompt } from "@/components/newsletter-prompt";
import { EnforcementPdfLink } from "@/components/pdf-link";
import { SiteLink } from "@/components/site-link";
import { companyForOpid } from "@/lib/company-read";
import { getRecord } from "@/lib/data";
import { enrichIncidentReports } from "@/lib/case-incident-reports";
import { enforcementCasesForIncident, reportsForEnforcement } from "@/lib/incident-link-read";
import type { RelatedIncidentReport } from "@/lib/incident-links";
import { cachedEnforcementDocuments } from "@/lib/enforcement-docs";
import { formatDate, formatMoney, formatNumber, isHttpUrl, recordTypeLabel, safeDecode } from "@/lib/format";
import { dojForCpf } from "@/lib/doj";
import { displayedNrcNumbers, exampleNrcNumbers } from "@/lib/nrc-examples";
import { civilPenaltyView } from "@/lib/penalty";
import { nrcHref } from "@/lib/nrc-display";
import { nrcSeqnosPresent } from "@/lib/nrc-read";
import { cfrCitationText } from "@/lib/cfr";
import { cfrHref, operatorHref } from "@/lib/records";
import { failureReportIncidentNotes, failureReports } from "@/lib/failure-report-catalog";
import { incidentNoteForCase, type FailureReportIncidentNote } from "@/lib/failure-report-incident-notes";
import { failureReportsForRecord } from "@/lib/failure-reports";
import { foiaForRecord } from "@/lib/foia-read";
import { isStableRecordId } from "@/lib/public-cache";
import { redactNarrative } from "@/lib/redact";
import type { EnforcementDocument, PhmsaRecord } from "@/lib/types";

export const revalidate = 604800;
export const dynamicParams = true;

export async function generateStaticParams(): Promise<Array<{ id: string }>> {
  return [];
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const decoded = safeDecode(id);
  if (!isStableRecordId(decoded)) return { title: "Record not found" };
  const record = await getRecord(decoded);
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
  const decoded = safeDecode(id);
  if (!isStableRecordId(decoded)) notFound();
  const record = await getRecord(decoded);
  if (!record) notFound();

  const documents = record.record_type === "enforcement" ? await cachedEnforcementDocuments(record.case_or_report_id) : null;
  const nrcNumbers = displayedNrcNumbers(record);
  const relatedReports =
    record.record_type === "enforcement"
      ? await enrichIncidentReports(record.case_or_report_id, reportsForEnforcement(record))
      : [];
  const relatedIncidents = await Promise.all(relatedReports.map((report) => getRecord(report.report_id)));
  const relatedCases = record.record_type === "incident" ? await enforcementCasesForIncident(record.case_or_report_id) : [];
  const relatedNrc = relatedReports.map((report, index) =>
    relatedIncidents[index] ? displayedNrcNumbers(relatedIncidents[index]) : exampleNrcNumbers(report.report_id),
  );
  const nrcPresent = await nrcSeqnosPresent([...nrcNumbers, ...relatedNrc.flat()]);
  const company = await companyForOpid(record.opid);
  const doj = record.record_type === "enforcement" ? await dojForCpf(record.case_or_report_id) : null;
  const foia = await foiaForRecord(record.record_type === "enforcement" ? "case" : "incident", record.case_or_report_id);
  const matchedFailureReports = failureReportsForRecord(
    failureReports,
    record.case_or_report_id,
    foia.map((document) => document.id),
  );
  const incidentNote =
    record.record_type === "enforcement" ? incidentNoteForCase(failureReportIncidentNotes, record.case_or_report_id) : null;
  const penalty = civilPenaltyView(
    record,
    doj ? { civil_penalty: doj.civil_penalty, case_numbers: doj.case_numbers, cpfs: doj.cpfs } : null,
    record.case_or_report_id,
  );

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
            {record.record_type === "enforcement" ? (
              <EnforcementPdfLink cpf={record.case_or_report_id} pdfUrl={documents?.pdfUrl ?? record.pdf_url}>
                <span className="mono">{record.case_or_report_id}</span>
                <span>PDF ↗</span>
              </EnforcementPdfLink>
            ) : (
              <span className="mono">{record.case_or_report_id}</span>
            )}
          </Fact>
          {record.record_type === "incident" ? (
            <Fact term={nrcNumbers.length > 1 ? "Initial NRC reports" : "Initial NRC report"}>
              <NrcNumberList numbers={nrcNumbers} present={nrcPresent} />
            </Fact>
          ) : null}
          <Fact term="Date">
            <time dateTime={record.date ?? undefined}>{formatDate(record.date)}</time>
          </Fact>
          <Fact term="Operator">
            <Link href={operatorHref(record.opid)}>{record.operator_name}</Link>
            <span className="mono"> · OpID {record.opid}</span>
            {company ? (
              <span>
                {" · "}
                <Link href={`/companies/${company.slug}`}>
                  Part of the {company.display_name} group ({company.opid_count} OPIDs)
                </Link>
              </span>
            ) : null}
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
          <Fact term="Civil penalty">
            {penalty ? (
              <>
                {penalty.line}
                {penalty.basis ? <span className="note"> · {penalty.basis}</span> : null}
                {penalty.relatedCpfs.length > 0 ? (
                  <span className="note"> · The published DOJ civil penalty also covers {penalty.relatedCpfs.join(", ")}.</span>
                ) : null}
              </>
            ) : null}
          </Fact>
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
                  <Link href={cfrHref(section)}>{cfrCitationText(section)}</Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {documents ? <DocumentList documents={documents.documents} casePageUrl={documents.casePageUrl} /> : null}
        <FailureReportList reports={matchedFailureReports} />
        <FoiaReadingRoom documents={foia} />

        {record.record_type === "incident" ? <IncidentNarrative narrative={record.narrative} /> : null}

        {record.record_type === "enforcement" ? (
          <RelatedIncidents
            reports={relatedReports}
            incidents={relatedIncidents}
            nrcNumbers={relatedNrc}
            present={nrcPresent}
            incidentNote={incidentNote}
          />
        ) : null}
        {record.record_type === "incident" ? <RelatedCases cases={relatedCases} /> : null}

        <NewsletterPrompt context={record.record_type === "incident" ? "incident" : "enforcement"} />

        <p className="source-line">
          {isHttpUrl(record.source_url) ? (
            <SiteLink href={record.source_url ?? ""}>
              Official PHMSA source
            </SiteLink>
          ) : (
            "Official source not listed"
          )}
          {isHttpUrl(record.source_page) && record.source_page !== record.source_url ? (
            <>
              {" · "}
              <SiteLink href={record.source_page ?? ""}>
                Source page
              </SiteLink>
            </>
          ) : null}
        </p>
        <Related record={record} />
      </div>
    </div>
  );
}

function DocumentList({ documents, casePageUrl }: { documents: EnforcementDocument[]; casePageUrl: string }) {
  return (
    <section className="documents" aria-labelledby="phmsa-docs">
      <h2 id="phmsa-docs">Official PHMSA Documents (PDF)</h2>
      {documents.length > 0 ? (
        <ul className="doc-list">
          {documents.map((document) => (
            <li key={document.url}>
              <SiteLink href={document.url}>
                {document.label} PDF ↗
              </SiteLink>
            </li>
          ))}
        </ul>
      ) : (
        <p className="note">PHMSA has not posted a PDF for this case yet.</p>
      )}
      <p className="note">
        <SiteLink href={casePageUrl}>
          PHMSA case page ↗
        </SiteLink>
      </p>
    </section>
  );
}

function IncidentNarrative({ narrative }: { narrative?: string | null }) {
  const text = redactNarrative(narrative) ?? "";
  if (!text) {
    return <p className="note narrative-missing">No narrative included in this PHMSA filing.</p>;
  }
  return (
    <section className="narrative" aria-labelledby="incident-narrative">
      <h2 id="incident-narrative">Incident Narrative</h2>
      <p className="narrative-label">Operator narrative from the PHMSA filing.</p>
      <div className="narrative-body">{text}</div>
    </section>
  );
}

function NrcNumberList({ numbers, present }: { numbers: string[]; present: Set<string> }) {
  if (numbers.length === 0) return null;
  return (
    <ul className="nrc-links">
      {numbers.map((number, index) => {
        const label = index === 0 ? "Initial NRC report" : "Additional NRC report";
        const text = `${label} #${number}`;
        return (
          <li key={number}>
            {present.has(number) ? <Link href={nrcHref(number)}>{text}</Link> : <span>{text}</span>}
          </li>
        );
      })}
    </ul>
  );
}

function RelatedIncidents({
  reports,
  incidents,
  nrcNumbers,
  present,
  incidentNote,
}: {
  reports: RelatedIncidentReport[];
  incidents: (PhmsaRecord | null)[];
  nrcNumbers: string[][];
  present: Set<string>;
  incidentNote: FailureReportIncidentNote | null;
}) {
  if (reports.length === 0 && !incidentNote) return null;
  return (
    <section className="documents" aria-labelledby="related-incidents">
      <h2 id="related-incidents">Related incident reports</h2>
      {reports.length > 0 ? (
        <ul className="doc-list">
          {reports.map((report, index) => {
            const incident = incidents[index];
            const numbers = nrcNumbers[index] ?? [];
            return (
              <li key={report.report_id}>
                {incident ? (
                  <Link href={`/records/${encodeURIComponent(incident.case_or_report_id)}`}>
                    {report.report_id}
                    {incident.date ? ` · ${formatDate(incident.date)}` : ""} · {incident.title}
                  </Link>
                ) : (
                  <span>
                    {report.system_label} {report.report_number}
                    <span className="note"> · Not in the loaded incident archive</span>
                  </span>
                )}
                <NrcNumberList numbers={numbers} present={present} />
                {report.pdf_url ? (
                  <SiteLink href={report.pdf_url}>
                    30-day report PDF ↗
                  </SiteLink>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {incidentNote ? (
        <p className="note incident-note">
          {incidentNote.note}
          {incidentNote.verifiedIncidentIds.length > 0 ? (
            <>
              {" "}
              {incidentNote.verifiedIncidentIds.map((id, index) => (
                <span key={id}>
                  {index > 0 ? " · " : null}
                  <Link href={`/records/${encodeURIComponent(id)}`}>{id}</Link>
                </span>
              ))}
            </>
          ) : null}
        </p>
      ) : null}
    </section>
  );
}

function RelatedCases({ cases }: { cases: PhmsaRecord[] }) {
  if (cases.length === 0) return null;
  return (
    <section className="documents" aria-labelledby="related-cases">
      <h2 id="related-cases">Related enforcement cases</h2>
      <ul className="doc-list">
        {cases.map((item) => (
          <li key={item.case_or_report_id}>
            <Link href={`/records/${encodeURIComponent(item.case_or_report_id)}`}>
              {item.case_or_report_id}
              {item.case_type ? ` · ${item.case_type}` : ""}
              {item.status ? ` · ${item.status}` : ""}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Related({ record }: { record: PhmsaRecord }) {
  return (
    <p className="note" style={{ marginTop: "0.8rem" }}>
      <Link href={operatorHref(record.opid)}>All filings for {record.operator_name}</Link>
      {record.record_type === "incident" ? " · Preparer, authorizer, and local contact fields are not republished." : null}
    </p>
  );
}
