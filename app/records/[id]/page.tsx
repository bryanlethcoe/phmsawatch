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
import { nrcMismatchNotesForIncident, type IncidentNrcMismatchNote } from "@/lib/incident-nrc-mismatch-notes";
import {
  relatedFederalActionPenaltyLine,
  relatedFederalActionsForCase,
  relatedFederalActionsForIncident,
  type IncidentRelatedFederalAction,
} from "@/lib/incident-related-federal-actions";
import { civilPenaltyView } from "@/lib/penalty";
import { nrcHref } from "@/lib/nrc-display";
import { nrcSeqnosPresent } from "@/lib/nrc-read";
import {
  verifiedCasesForIncident,
  verifiedMissingLinksForCase,
  type VerifiedMissingIncidentLink,
} from "@/lib/verified-missing-incident-links";
import { cfrCitationText } from "@/lib/cfr";
import { cfrHref, operatorHref } from "@/lib/records";
import { failureReportIncidentNotes, failureReports } from "@/lib/failure-report-catalog";
import { incidentNoteForCase, type FailureReportIncidentNote } from "@/lib/failure-report-incident-notes";
import { failureReportsForRecord } from "@/lib/failure-reports";
import { operatorTimelineHref, timelineHref } from "@/lib/timelines";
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
  const nrcMismatchNotes = record.record_type === "incident" ? nrcMismatchNotesForIncident(record.case_or_report_id) : [];
  const relatedReports =
    record.record_type === "enforcement"
      ? await enrichIncidentReports(record.case_or_report_id, reportsForEnforcement(record))
      : [];
  const relatedFederalActions =
    record.record_type === "incident"
      ? relatedFederalActionsForIncident(record.case_or_report_id, record.date)
      : relatedFederalActionsForCase(
          record.case_or_report_id,
          relatedReports.map((report) => report.report_id),
        );
  const relatedIncidents = await Promise.all(relatedReports.map((report) => getRecord(report.report_id)));
  const relatedCases = record.record_type === "incident" ? await enforcementCasesForIncident(record.case_or_report_id) : [];
  const verifiedLinks = record.record_type === "enforcement" ? verifiedMissingLinksForCase(record.case_or_report_id) : null;
  const verifiedIncidentIds = verifiedLinks
    ? [...verifiedLinks.incident_ids, ...(verifiedLinks.historical_incident_ids ?? [])]
    : [];
  const verifiedIncidents = await Promise.all(verifiedIncidentIds.map((id) => getRecord(id)));
  const relatedNrc = relatedReports.map((report, index) =>
    relatedIncidents[index] ? displayedNrcNumbers(relatedIncidents[index]) : exampleNrcNumbers(report.report_id),
  );
  const nrcPresent = await nrcSeqnosPresent([
    ...nrcNumbers,
    ...relatedNrc.flat(),
    ...nrcMismatchNotes.map((note) => note.verified_nrc),
  ]);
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
          {record.record_type === "incident" && (nrcNumbers.length > 0 || nrcMismatchNotes.length > 0) ? (
            <Fact term={nrcNumbers.length > 1 ? "Initial NRC reports" : "Initial NRC report"}>
              <NrcNumberList numbers={nrcNumbers} present={nrcPresent} />
              <NrcMismatchNotes notes={nrcMismatchNotes} />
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
        {record.record_type === "enforcement" ? (
          <VerifiedIncidentLinks entry={verifiedLinks} incidents={verifiedIncidents} />
        ) : null}
        {record.record_type === "incident" ? <RelatedCases cases={relatedCases} /> : null}
        <RelatedFederalActions actions={relatedFederalActions} />
        <TimelineLink
          record={record}
          relatedReports={relatedReports}
          relatedCases={relatedCases}
          nrcNumbers={nrcNumbers}
          verifiedIncidentIds={verifiedIncidentIds}
        />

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

function NrcMismatchNotes({ notes }: { notes: IncidentNrcMismatchNote[] }) {
  if (notes.length === 0) return null;
  return (
    <div className="nrc-mismatch-notes">
      {notes.map((note) => (
        <p className="note" key={`${note.incident_id}-${note.listed_nrc}-${note.verified_nrc}`}>
          {note.note} <Link href={nrcHref(note.verified_nrc)}>{note.verified_nrc}</Link>.
        </p>
      ))}
    </div>
  );
}

function VerifiedIncidentLinks({
  entry,
  incidents,
}: {
  entry: VerifiedMissingIncidentLink | null;
  incidents: (PhmsaRecord | null)[];
}) {
  if (!entry) return null;
  const ids = [...entry.incident_ids, ...(entry.historical_incident_ids ?? [])];
  const byId = new Map(ids.map((id, index) => [id, incidents[index] ?? null]));
  const compact = entry.incident_ids.length > 8;
  const previewIds = compact ? entry.incident_ids.slice(0, 8) : entry.incident_ids;
  const remainingIds = compact ? entry.incident_ids.slice(8) : [];
  return (
    <section className="documents" aria-labelledby="verified-incident-links">
      <h2 id="verified-incident-links">Verified incident links</h2>
      <p className="note">{entry.note}</p>
      {compact ? (
        <>
          <IncidentIdChips ids={previewIds} incidents={byId} summaries={entry.incident_summaries} />
          {remainingIds.length > 0 ? (
            <details className="verified-incident-more">
              <summary>
                Show {remainingIds.length} more verified incidents
              </summary>
              <IncidentIdChips ids={remainingIds} incidents={byId} summaries={entry.incident_summaries} />
            </details>
          ) : null}
        </>
      ) : (
        <ul className="doc-list">
          {entry.incident_ids.map((id) => {
            const incident = byId.get(id) ?? null;
            const summary = entry.incident_summaries?.[id];
            return (
              <li key={id}>
                <Link href={`/records/${encodeURIComponent(id)}`}>
                  {id}
                  {incident?.date ? ` · ${formatDate(incident.date)}` : ""}
                  {incident ? ` · ${incident.title}` : ""}
                </Link>
                {summary ? <p className="note">{summary}</p> : null}
              </li>
            );
          })}
        </ul>
      )}
      {(entry.historical_incident_ids ?? []).length > 0 ? (
        <>
          {entry.historical_note ? <p className="note">{entry.historical_note}</p> : null}
          <ul className="doc-list">
            {(entry.historical_incident_ids ?? []).map((id) => {
              const incident = byId.get(id) ?? null;
              return (
                <li key={id}>
                  <Link href={`/records/${encodeURIComponent(id)}`}>
                    {id}
                    {incident?.date ? ` · ${formatDate(incident.date)}` : ""}
                    {incident ? ` · ${incident.title}` : ""}
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
    </section>
  );
}

function IncidentIdChips({
  ids,
  incidents,
  summaries,
}: {
  ids: string[];
  incidents: Map<string, PhmsaRecord | null>;
  summaries?: Record<string, string>;
}) {
  return (
    <ul className="chips">
      {ids.map((id) => {
        const incident = incidents.get(id);
        const summary = summaries?.[id];
        return (
          <li key={id}>
            <Link href={`/records/${encodeURIComponent(id)}`} title={summary ?? incident?.title ?? id}>
              {id}
            </Link>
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

function RelatedFederalActions({ actions }: { actions: IncidentRelatedFederalAction[] }) {
  if (actions.length === 0) return null;
  return (
    <section className="documents" aria-labelledby="related-federal-actions">
      <h2 id="related-federal-actions">Related federal action</h2>
      <p className="note">
        Separate EPA/DOJ Clean Water Act action, not PHMSA enforcement. Non-PHMSA source. This settlement is not a PHMSA
        civil penalty and is not included in PHMSA penalty totals.
      </p>
      <ul className="doc-list">
        {actions.map((action) => (
          <li key={action.source_url}>
            <SiteLink href={action.source_url}>
              {action.source_label} · {formatDate(action.source_date)} · {action.title} ↗
            </SiteLink>
            <p className="note">
              {action.label} · {relatedFederalActionPenaltyLine(action)}
            </p>
            <p className="note">
              {action.court} · {action.docket}
              {action.entered_date
                ? ` · Consent decree entered ${formatDate(action.entered_date)}`
                : ` · Proposed consent decree lodged ${formatDate(action.lodged_date)}`}
            </p>
            {action.entered_date && action.entry_source_url ? (
              <p className="note">
                Entry confirmed from{" "}
                <SiteLink href={action.entry_source_url}>{action.entry_source_label ?? "court docket"} ↗</SiteLink>
                {action.entered_decree_url ? (
                  <>
                    {" · "}
                    <SiteLink href={action.entered_decree_url}>Entered consent decree ↗</SiteLink>
                  </>
                ) : null}
              </p>
            ) : null}
            <p className="note">{action.decree_terms}</p>
            <p className="note">{action.note}</p>
            <p className="note">
              Incident{" "}
              <Link href={`/records/${encodeURIComponent(action.incident_id)}`}>{action.incident_id}</Link>
              {action.case_ids.length > 0 ? (
                <>
                  {" · "}
                  {action.case_ids.map((cpf, index) => (
                    <span key={cpf}>
                      {index > 0 ? ", " : null}
                      <Link href={`/records/${encodeURIComponent(cpf)}`}>{cpf}</Link>
                    </span>
                  ))}
                </>
              ) : null}
            </p>
          </li>
        ))}
      </ul>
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

function TimelineLink({
  record,
  relatedReports,
  relatedCases,
  nrcNumbers,
  verifiedIncidentIds,
}: {
  record: PhmsaRecord;
  relatedReports: RelatedIncidentReport[];
  relatedCases: PhmsaRecord[];
  nrcNumbers: string[];
  verifiedIncidentIds: string[];
}) {
  const href =
    record.record_type === "incident"
      ? timelineHref(record.case_or_report_id)
      : relatedReports[0]
        ? timelineHref(relatedReports[0].report_id)
        : verifiedIncidentIds[0]
          ? timelineHref(verifiedIncidentIds[0])
          : timelineHref(record.case_or_report_id);
  const show =
    record.record_type === "incident"
      ? nrcNumbers.length > 0 || relatedCases.length > 0 || verifiedCasesForIncident(record.case_or_report_id).length > 0
      : relatedReports.length > 0 || verifiedIncidentIds.length > 0;
  if (!show) return null;
  return (
    <p className="note" style={{ marginTop: "0.8rem" }}>
      <Link href={href}>Incident-to-enforcement timeline</Link>
      {" · "}
      <Link href={operatorTimelineHref(record.opid)}>Operator timeline</Link>
    </p>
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
