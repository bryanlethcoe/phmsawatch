import type { Metadata } from "next";
import Link from "next/link";
import { SiteLink } from "@/components/site-link";
import { listDojCases } from "@/lib/doj";
import { getRecord } from "@/lib/data";
import { formatDate, formatMoney } from "@/lib/format";

export const metadata: Metadata = {
  title: "DOJ cases",
  description: "Pipeline civil penalties resolved through the Department of Justice, as published by PHMSA.",
  alternates: { canonical: "/doj-cases" },
};

export default async function DojCasesPage() {
  const { cases, dataAsOf } = await listDojCases();
  return (
    <div className="page">
      <div className="wrap">
        <p className="kicker">Department of Justice</p>
        <h1 className="page-title">DOJ civil penalty cases</h1>
        <p className="lede">
          Cases PHMSA lists as resolved through the Department of Justice. The dollar figure is the civil penalty as published. It is not a full settlement total, and it does not include injunctive relief.
        </p>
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
        <p className="note" style={{ marginTop: "1rem" }}>
          Source: PHMSA civil penalties, DOJ cases{dataAsOf ? `, as of ${dataAsOf}` : ""}. El Paso (CPF 420011004, 2001) is listed here even though it predates the enforcement archive.
        </p>
      </div>
    </div>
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
