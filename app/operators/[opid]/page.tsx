import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RecordList } from "@/components/record-list";
import { getDataset } from "@/lib/data";
import { formatCompactMoney, formatMoney, safeDecode } from "@/lib/format";
import { buildOperators, cfrHref, recordsForOperator } from "@/lib/records";

export async function generateMetadata({ params }: { params: Promise<{ opid: string }> }): Promise<Metadata> {
  const { opid } = await params;
  const dataset = await getDataset();
  const operator = buildOperators(dataset.records).find((item) => item.opid === safeDecode(opid));
  if (!operator) return { title: "Operator not found" };
  return {
    title: `${operator.operator_name} (OpID ${operator.opid})`,
    description: `Enforcement history and incident filings for ${operator.operator_name}, PHMSA OpID ${operator.opid}.`,
    alternates: { canonical: `/operators/${encodeURIComponent(operator.opid)}` },
  };
}

export default async function OperatorPage({ params }: { params: Promise<{ opid: string }> }) {
  const { opid: raw } = await params;
  const opid = safeDecode(raw);
  const dataset = await getDataset();
  const operator = buildOperators(dataset.records).find((item) => item.opid === opid);
  if (!operator) notFound();

  const records = recordsForOperator(dataset.records, opid);
  const enforcement = records.filter((record) => record.record_type === "enforcement");
  const incidents = records.filter((record) => record.record_type === "incident");
  const sections = [...new Set(enforcement.flatMap((record) => record.cfr_sections))].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true }),
  );

  return (
    <div className="page">
      <div className="wrap">
        <p className="crumbs">
          <Link href="/operators">Operators</Link>
          {" / "}
          <span className="mono">{operator.opid}</span>
        </p>
        <p className="kicker">OpID {operator.opid}</p>
        <h1 className="page-title">{operator.operator_name}</h1>
        <p className="lede">
          {operator.enforcement_count} enforcement {operator.enforcement_count === 1 ? "case" : "cases"}
          {" · "}
          {operator.incident_count} incident {operator.incident_count === 1 ? "filing" : "filings"}
          {operator.proposed_penalty > 0 ? ` · ${formatCompactMoney(operator.proposed_penalty)} proposed` : ""}
        </p>
        <p className="note" style={{ marginTop: "0.45rem" }}>
          {operator.system_types.join(" · ") || "System not listed"}
          {operator.regions.length ? ` · ${operator.regions.join(", ")}` : ""}
          {operator.states.length ? ` · ${operator.states.join(", ")}` : ""}
        </p>

        {enforcement.length > 0 ? (
          <div style={{ marginTop: "1rem" }}>
            <p className="kicker">Cited 49 CFR sections</p>
            {sections.length > 0 ? (
              <ul className="chips">
                {sections.map((section) => (
                  <li key={section}>
                    <Link href={cfrHref(section)}>§{section}</Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="note">None of these enforcement cases cite a 49 CFR section.</p>
            )}
          </div>
        ) : null}

        <div className="split" style={{ marginTop: "1.5rem" }}>
          <section aria-labelledby="enf-history">
            <div className="section-head">
              <h2 id="enf-history">Enforcement history</h2>
              <span className="count">{formatMoney(operator.proposed_penalty)} proposed</span>
            </div>
            <RecordList records={enforcement} empty="No enforcement cases in the current dataset." />
          </section>
          <section aria-labelledby="inc-history">
            <div className="section-head">
              <h2 id="inc-history">Incident / accident filings</h2>
              <span className="count">{incidents.length}</span>
            </div>
            <RecordList records={incidents} empty="No incident filings in the current dataset." />
          </section>
        </div>

        <p className="source-line">
          Official sources:{" "}
          <a href="https://primis.phmsa.dot.gov/enforcement-data/" rel="noopener noreferrer">
            PHMSA enforcement data
          </a>
          {" · "}
          <a
            href="https://www.phmsa.dot.gov/data-and-statistics/pipeline/distribution-transmission-gathering-lng-and-liquid-accident-and-incident-data"
            rel="noopener noreferrer"
          >
            PHMSA incident and accident data
          </a>
        </p>
      </div>
    </div>
  );
}
