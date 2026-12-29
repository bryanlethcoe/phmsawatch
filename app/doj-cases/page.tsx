import type { Metadata } from "next";
import Link from "next/link";
import { SiteLink } from "@/components/site-link";
import { listDojCases } from "@/lib/doj";
import { getRecord } from "@/lib/data";
import { formatDate, formatMoney } from "@/lib/format";
import {
  historicalFederalSettlements,
  incidentLinkedFederalSettlements,
  relatedFederalActionPenaltyLine,
  relatedFederalActionStatusLine,
  type FederalSettlement,
} from "@/lib/incident-related-federal-actions";

export const metadata: Metadata = {
  title: "DOJ / EPA Cases",
  description:
    "PHMSA civil penalties resolved through the Department of Justice, plus verified EPA and DOJ pipeline-release settlements and cleanup orders.",
  alternates: { canonical: "/doj-cases" },
};

export default async function DojCasesPage() {
  const { cases, dataAsOf } = await listDojCases();
  const incidentLinked = incidentLinkedFederalSettlements();
  const historical = historicalFederalSettlements();
  return (
    <div className="page">
      <div className="wrap">
        <p className="kicker">Department of Justice and Environmental Protection Agency</p>
        <h1 className="page-title">DOJ / EPA Cases</h1>
        <p className="lede">
          Pipeline cases PHMSA lists as resolved through the Department of Justice, and verified EPA or DOJ
          pipeline-release settlements and cleanup orders. EPA and DOJ figures are separate from PHMSA civil penalties
          and are not added to PHMSA penalty totals.
        </p>
        <p className="note">
          <a href="#phmsa-doj-cases">PHMSA-referred DOJ cases</a>
          {" · "}
          <a href="#incident-linked-epa">Incident-linked EPA/DOJ settlements</a>
          {" · "}
          <a href="#historical-epa">Earlier pipeline-release settlements</a>
        </p>

        <section className="documents" aria-labelledby="phmsa-doj-cases">
          <h2 id="phmsa-doj-cases">PHMSA-referred DOJ cases</h2>
          <p className="note">
            Cases PHMSA lists as resolved through the Department of Justice. The dollar figure is the civil penalty as
            published. It is not a full settlement total, and it does not include injunctive relief.
          </p>
          <div className="table-scroll">
          <table className="materials" style={{ marginTop: "1rem" }}>
            <thead>
              <tr>
                <th>Closed</th>
                <th>Docket</th>
                <th>CPF</th>
                <th>Operator</th>
                <th>Civil penalty</th>
              </tr>
            </thead>
            <tbody>
              {cases.map((item) => (
                <tr key={item.id}>
                  <td>{item.closed_date ? formatDate(item.closed_date) : "—"}</td>
                  <td>{item.case_numbers.join(", ") || "—"}</td>
                  <td>
                    {item.cpfs.map((cpf, index) => (
                      <span key={cpf}>
                        {index > 0 ? ", " : null}
                        <CpfLink cpf={cpf} />
                      </span>
                    ))}
                  </td>
                  <td>{item.operators.map((operator) => operator.name).join("; ") || "—"}</td>
                  <td>{formatMoney(item.civil_penalty)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <p className="note" style={{ marginTop: "1rem" }}>
            Source: PHMSA civil penalties, DOJ cases{dataAsOf ? `, as of ${dataAsOf}` : ""}. El Paso (CPF 420011004, 2001) is
            listed here even though it predates the enforcement archive.
          </p>
        </section>

        <SettlementSection
          id="incident-linked-epa"
          title="Incident-linked EPA/DOJ settlements"
          intro="These are separate EPA/DOJ Clean Water Act actions, not PHMSA enforcement. They are tied to a PHMSA incident filing. Each figure is quoted as the source reported it. The amount is not added to PHMSA penalty totals."
          settlements={incidentLinked}
        />
        <SettlementSection
          id="historical-epa"
          title="Earlier pipeline-release settlements"
          intro="These EPA/DOJ pipeline-release settlements and the Sunoco 2016 settlement are not matched to a PHMSA Watch incident filing. Spills before 2010 sit outside the incident archive. Each figure is quoted as EPA reported it and is not added to PHMSA penalty totals."
          settlements={historical}
        />
      </div>
    </div>
  );
}

function SettlementSection({
  id,
  title,
  intro,
  settlements,
}: {
  id: string;
  title: string;
  intro: string;
  settlements: FederalSettlement[];
}) {
  if (settlements.length === 0) return null;
  return (
    <section className="documents" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <p className="note">{intro}</p>
      <ul className="doc-list">
        {settlements.map((settlement) => (
          <li key={settlement.id}>
            <SiteLink href={settlement.source_url}>
              {settlement.title} ↗
            </SiteLink>
            <p className="note">
              {formatDate(settlement.source_date)} · {settlement.label} · {relatedFederalActionPenaltyLine(settlement)}
            </p>
            {settlement.proposed ? (
              <p className="note">Proposed settlement · {formatDate(settlement.source_date)}</p>
            ) : null}
            <p className="note">
              Separate EPA/DOJ action, not PHMSA enforcement · Non-PHMSA source · {settlement.source_label}
            </p>
            {settlement.court || settlement.docket ? (
              <p className="note">
                {settlement.court} · {settlement.docket}
                {settlement.entered_date
                  ? ` · Consent decree entered ${formatDate(settlement.entered_date)}`
                  : settlement.lodged_date
                    ? ` · Proposed consent decree lodged ${formatDate(settlement.lodged_date)}`
                    : ""}
              </p>
            ) : null}
            {relatedFederalActionStatusLine(settlement) ? (
              <p className="note">{relatedFederalActionStatusLine(settlement)}</p>
            ) : null}
            {settlement.entered_date && settlement.entry_source_url ? (
              <p className="note">
                Entry confirmed from{" "}
                <SiteLink href={settlement.entry_source_url}>{settlement.entry_source_label ?? "court docket"} ↗</SiteLink>
              </p>
            ) : null}
            {settlement.decree_terms ? <p className="note">{settlement.decree_terms}</p> : null}
            <p className="note">{settlement.note}</p>
            <p className="note">
              {settlement.incidents.map((incident, index) => (
                <span key={incident.incident_id}>
                  {index > 0 ? " · " : null}
                  <Link href={`/records/${encodeURIComponent(incident.incident_id)}`}>
                    {incident.incident_id}
                    {` · ${formatDate(incident.incident_date)}`}
                  </Link>
                </span>
              ))}
              {settlement.case_ids.map((cpf) => (
                <span key={cpf}>
                  {settlement.incidents.length > 0 ? " · " : null}
                  <Link href={`/records/${encodeURIComponent(cpf)}`}>{cpf}</Link>
                </span>
              ))}
              {settlement.operators.map((operator) => (
                <span key={operator.opid}>
                  {" · "}
                  <Link href={`/operators/${encodeURIComponent(operator.opid)}`}>
                    {operator.name} · OpID {operator.opid}
                  </Link>
                </span>
              ))}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

async function CpfLink({ cpf }: { cpf: string }) {
  const record = await getRecord(cpf);
  if (!record) {
    return (
      <SiteLink href={`https://primis.phmsa.dot.gov/enforcement-data/case/${encodeURIComponent(cpf)}`}>
        {cpf}
      </SiteLink>
    );
  }
  return <Link href={`/records/${encodeURIComponent(cpf)}`}>{cpf}</Link>;
}
