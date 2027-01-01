import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { NewsletterPrompt } from "@/components/newsletter-prompt";
import { NrcDisclaimer } from "@/components/nrc-disclaimer";
import { SiteLink } from "@/components/site-link";
import { formatDate, recordTypeLabel, safeDecode } from "@/lib/format";
import { formatCoordinate, formatNrcClock, nrcFlagLabel, nrcTitle } from "@/lib/nrc-display";
import { nrcReasonLabel } from "@/lib/nrc-filter";
import { enforcementCasesForIncident } from "@/lib/incident-link-read";
import { getNrcReport, nrcNumberQuery, phmsaIncidentsForNrc, uniqueOperatorForCompany } from "@/lib/nrc-read";
import { operatorHref, recordHref } from "@/lib/records";
import { nrcTimelineHref } from "@/lib/timelines";
import { redactNrcDescription } from "@/lib/redact";
import type { NrcMaterial, PhmsaRecord } from "@/lib/types";

export const revalidate = 604800;
export const dynamicParams = true;

export async function generateStaticParams(): Promise<Array<{ seqnos: string }>> {
  return [];
}

export async function generateMetadata({ params }: { params: Promise<{ seqnos: string }> }): Promise<Metadata> {
  const { seqnos } = await params;
  const decoded = safeDecode(seqnos);
  if (!nrcNumberQuery(decoded)) return { title: "NRC notification not found" };
  const record = await getNrcReport(decoded);
  if (!record) return { title: "NRC notification not found" };
  return {
    title: `NRC ${record.seqnos}`,
    description: `Unverified NRC initial notification ${record.seqnos}. ${nrcTitle(record)}`.slice(0, 180),
    alternates: { canonical: `/nrc/${encodeURIComponent(record.seqnos)}` },
  };
}

export default async function NrcPage({ params }: { params: Promise<{ seqnos: string }> }) {
  const { seqnos } = await params;
  const decoded = safeDecode(seqnos);
  if (!nrcNumberQuery(decoded)) notFound();
  const record = await getNrcReport(decoded);
  if (!record) notFound();
  const [filings, operator] = await Promise.all([
    phmsaIncidentsForNrc(record.seqnos),
    uniqueOperatorForCompany(record.responsible_company),
  ]);
  const description = redactNrcDescription(record.description, record.seqnos);

  return (
    <div className="page">
      <div className="wrap" style={{ maxWidth: "860px" }}>
        <p className="crumbs">
          <Link href="/?type=nrc">NRC notifications</Link>
          {" / "}
          <span className="mono">{record.seqnos}</span>
        </p>
        <NrcDisclaimer />
        <p className="kicker">
          {recordTypeLabel("nrc")}
          {record.potential ? " · Potential release" : ""}
          {record.incident_type ? ` · ${record.incident_type}` : ""}
        </p>
        <h1 className="page-title">{nrcTitle(record)}</h1>
        <p className="note">Unverified initial report. This is not a PHMSA incident filing.</p>

        <dl className="facts">
          <Fact term="NRC report number">
            <span className="mono">{record.seqnos}</span>
          </Fact>
          <Fact term="Received">
            <time dateTime={record.received_at ?? undefined}>{formatNrcClock(record.received_at)}</time>
          </Fact>
          <Fact term="Incident date and time">{record.incident_datetime}</Fact>
          <Fact term="Incident timing">{record.incident_dtg}</Fact>
          <Fact term="Incident type">{record.incident_type}</Fact>
          <Fact term="Cause">{record.incident_cause}</Fact>
          <Fact term="Responsible company">
            {operator ? <Link href={operatorHref(operator.opid)}>{record.responsible_company}</Link> : record.responsible_company}
          </Fact>
          <Fact term="Organization type">{record.responsible_org_type}</Fact>
          <Fact term="State">{record.state}</Fact>
          <Fact term="County">{record.county}</Fact>
          <Fact term="Nearest city">{record.city}</Fact>
          <Fact term="Coordinates">{formatCoordinate(record.latitude, record.longitude)}</Fact>
          <Fact term="Offshore">{nrcFlagLabel(record.offshore)}</Fact>
          <Fact term="Platform or rig">{record.platform_rig_name}</Fact>
          <Fact term="Platform letter">{record.platform_letter}</Fact>
          <Fact term="OCS area">{record.location_area}</Fact>
          <Fact term="OCS block">{record.location_block}</Fact>
          <Fact term="OCSG number">{record.ocsg_number}</Fact>
          <Fact term="OCSP number">{record.ocsp_number}</Fact>
          <Fact term="Pipeline type">{record.pipeline_type}</Fact>
          <Fact term="DOT-regulated">{nrcFlagLabel(record.dot_regulated)}</Fact>
          <Fact term="Fire">{nrcFlagLabel(record.fire_involved)}</Fact>
          <Fact term="Evacuation">
            {flagWithCount(record.any_evacuations, record.number_evacuated)}
          </Fact>
          <Fact term="Injuries">{flagWithCount(record.any_injuries, record.number_injured)}</Fact>
          <Fact term="Fatalities">{flagWithCount(record.any_fatalities, record.number_fatalities)}</Fact>
          <Fact term="Federal agencies notified">{record.federal_agencies}</Fact>
          <Fact term="Potential release">{record.potential ? "Yes" : "No"}</Fact>
        </dl>

        {record.match_reasons.length > 0 ? (
          <div style={{ marginTop: "1.1rem" }}>
            <p className="kicker">Why this is in the oil and gas set</p>
            <ul className="chips">
              {record.match_reasons.map((reason) => (
                <li key={reason}>
                  <span className="chip">{nrcReasonLabel(reason)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <Materials materials={record.materials} />

        <section className="narrative" aria-labelledby="nrc-narrative">
          <h2 id="nrc-narrative">Description</h2>
          <p className="narrative-label">Initial description from the NRC report. Not investigated.</p>
          {description ? (
            <div className="narrative-body">{description}</div>
          ) : (
            <p className="note narrative-missing">No description was included in this NRC report.</p>
          )}
        </section>

        <p className="note" style={{ marginTop: "0.8rem" }}>
          Caller and reporter contact information is not published.
        </p>

        <p className="note" style={{ marginTop: "0.8rem" }}>
          <Link href={nrcTimelineHref(record.seqnos)}>Incident-to-enforcement timeline</Link>
        </p>
        <Filings filings={filings} />

        <NewsletterPrompt context="nrc" />

        <p className="source-line">
          <SiteLink href="https://nrc.uscg.mil/">
            National Response Center
          </SiteLink>
          {record.source_url ? (
            <>
              {" · "}
              <SiteLink href={record.source_url}>
                CY{record.source_year ? String(record.source_year).slice(-2) : ""} workbook
              </SiteLink>
            </>
          ) : null}
          {record.data_as_of ? ` · File dated ${record.data_as_of}` : null}
        </p>
      </div>
    </div>
  );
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

function flagWithCount(flag: string | null, count: number | null): string | null {
  const label = nrcFlagLabel(flag);
  if (!label) return null;
  if (count == null || flag !== "Y") return label;
  return `${label} · ${count}`;
}

function Materials({ materials }: { materials: NrcMaterial[] }) {
  if (materials.length === 0) return null;
  return (
    <section aria-labelledby="nrc-materials" style={{ marginTop: "1.4rem" }}>
      <h2 id="nrc-materials" className="kicker">
        Materials
      </h2>
      <table className="materials">
        <thead>
          <tr>
            <th>Material</th>
            <th>Amount</th>
            <th>Reached water</th>
            <th>Amount in water</th>
          </tr>
        </thead>
        <tbody>
          {materials.map((material, index) => (
            <tr key={`${material.name ?? "material"}-${index}`}>
              <td>{material.name ?? "Unnamed material"}</td>
              <td>{amount(material.amount, material.unit)}</td>
              <td>{material.reached_water ?? "—"}</td>
              <td>{amount(material.amount_in_water, material.amount_in_water_unit)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function amount(value: string | null, unit: string | null): string {
  if (!value && !unit) return "—";
  return [value, unit].filter(Boolean).join(" ");
}

async function Filings({ filings }: { filings: PhmsaRecord[] }) {
  if (filings.length === 0) {
    return <p className="note">No matching PHMSA incident filing is loaded for this NRC report number.</p>;
  }
  const cases = await Promise.all(filings.map((filing) => enforcementCasesForIncident(filing.case_or_report_id)));
  return (
    <section aria-labelledby="phmsa-filings" style={{ marginTop: "1.4rem" }}>
      <h2 id="phmsa-filings" className="kicker">
        PHMSA filing{filings.length === 1 ? "" : "s"}
      </h2>
      <ul className="doc-list">
        {filings.map((filing, index) => (
          <li key={filing.case_or_report_id}>
            <Link href={recordHref(filing)}>
              {filing.case_or_report_id}
              {filing.date ? ` · ${formatDate(filing.date)}` : ""} · {filing.title}
            </Link>
            {cases[index] && cases[index].length > 0 ? (
              <ul>
                {cases[index].map((item) => (
                  <li key={item.case_or_report_id}>
                    <Link href={recordHref(item)}>
                      Enforcement {item.case_or_report_id}
                      {item.case_type ? ` · ${item.case_type}` : ""}
                      {item.status ? ` · ${item.status}` : ""}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="note">No enforcement case in the loaded archive cites this incident report number.</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
