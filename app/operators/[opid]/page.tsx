import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DualPager } from "@/components/pager";
import { RecordList } from "@/components/record-list";
import { YearField } from "@/components/year-field";
import { getOperatorPage } from "@/lib/data";
import { formatCompactMoney, formatMoney, formatNumber, safeDecode } from "@/lib/format";
import { PAGE_SIZE, pageHref, parsePage } from "@/lib/paging";
import { cfrHref, parseSearchFilters } from "@/lib/records";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ opid: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const { opid } = await params;
  const query = await searchParams;
  const filters = parseSearchFilters(query);
  const operator = await getOperatorPage(safeDecode(opid), filters.year, parsePage(query));
  if (!operator) return { title: "Operator not found" };
  return {
    title: `${operator.operator.operator_name} (OpID ${operator.operator.opid})`,
    description: `Enforcement history and incident filings for ${operator.operator.operator_name}, PHMSA OpID ${operator.operator.opid}.`,
    alternates: { canonical: `/operators/${encodeURIComponent(operator.operator.opid)}` },
  };
}

export default async function OperatorPage({
  params,
  searchParams,
}: {
  params: Promise<{ opid: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { opid: raw } = await params;
  const query = await searchParams;
  const opid = safeDecode(raw);
  const filters = parseSearchFilters(query);
  const data = await getOperatorPage(opid, filters.year, parsePage(query));
  if (!data) notFound();

  const operator = data.operator;
  const yearQuery = filters.year ? { year: filters.year } : {};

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
          {formatNumber(data.enforcementTotal)} enforcement {data.enforcementTotal === 1 ? "case" : "cases"}
          {" · "}
          {formatNumber(data.incidentTotal)} incident {data.incidentTotal === 1 ? "filing" : "filings"}
          {data.proposedPenalty > 0 ? ` · ${formatCompactMoney(data.proposedPenalty)} proposed` : ""}
          {filters.year ? ` · ${filters.year}` : ""}
        </p>
        <p className="note" style={{ marginTop: "0.45rem" }}>
          {operator.system_types.join(" · ") || "System not listed"}
          {operator.regions.length ? ` · ${operator.regions.join(", ")}` : ""}
          {operator.states.length ? ` · ${operator.states.join(", ")}` : ""}
        </p>

        <form className="inline-filters" action={`/operators/${encodeURIComponent(operator.opid)}`} method="get">
          <YearField id="operator-year" years={data.years} value={filters.year} />
          <button className="button" type="submit">
            Apply
          </button>
          {filters.year ? <Link href={`/operators/${encodeURIComponent(operator.opid)}`}>All years</Link> : null}
        </form>

        {data.enforcementTotal > 0 ? (
          <div style={{ marginTop: "1rem" }}>
            <p className="kicker">Cited 49 CFR sections</p>
            {data.sections.length > 0 ? (
              <ul className="chips">
                {data.sections.map((section) => (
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
              <span className="count">{formatMoney(data.proposedPenalty)} proposed</span>
            </div>
            <RecordList
              records={data.enforcement}
              empty={
                data.enforcementTotal === 0
                  ? "No enforcement cases in the current dataset."
                  : "No enforcement cases on this page."
              }
            />
          </section>
          <section aria-labelledby="inc-history">
            <div className="section-head">
              <h2 id="inc-history">Incident / accident filings</h2>
              <span className="count">{formatNumber(data.incidentTotal)}</span>
            </div>
            <RecordList
              records={data.incidents}
              empty={
                data.incidentTotal === 0 ? "No incident filings in the current dataset." : "No incident filings on this page."
              }
            />
          </section>
        </div>
        <DualPager
          page={data.page}
          pageSize={PAGE_SIZE}
          enforcementTotal={data.enforcementTotal}
          incidentTotal={data.incidentTotal}
          hrefFor={(next) => pageHref(`/operators/${encodeURIComponent(operator.opid)}`, yearQuery, next)}
        />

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
