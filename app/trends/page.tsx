import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { OperatorSearch } from "@/components/operator-search";
import { TrendsResolutionSection } from "@/components/case-resolution";
import { TrendsCharts } from "@/components/trends-charts";
import { buildResolutionSnapshots, filterResolutionCases } from "@/lib/case-resolution";
import { loadResolutionCases } from "@/lib/case-resolution-data";
import { listFamilies } from "@/lib/company-read";
import { getOperatorIndex } from "@/lib/operator-index-data";
import { findOperator, operatorSuggestionLabel } from "@/lib/operator-index";
import { getTrendsFacets, loadTrends } from "@/lib/trends-data";
import { canonicalTrendsPath, isUnfiltered, parseTrendsRequest, trendsFilterLead } from "@/lib/trends-filters";
import { SYSTEM_TYPES } from "@/lib/types";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const params = await searchParams;
  const queried = Object.values(params).some((value) => {
    const raw = Array.isArray(value) ? value[0] : value;
    return Boolean((raw ?? "").trim());
  });
  return {
    title: "Trends",
    description: "PHMSA civil penalties, enforcement cases, cited regulations, and incident filings over time.",
    alternates: { canonical: "/trends" },
    robots: queried ? { index: false, follow: true } : { index: true, follow: true },
  };
}

export default async function TrendsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const [facets, families, operatorIndex] = await Promise.all([getTrendsFacets(), listFamilies(), getOperatorIndex()]);
  const request = parseTrendsRequest(params, { ...facets, companySlugs: families.map((family) => family.slug) });
  const canonical = canonicalTrendsPath(params, request);
  if (canonical) redirect(canonical);

  const trends = await loadTrends(request);
  const resolutionLoad = await loadResolutionCases();
  const filtered = !isUnfiltered(request);
  const family = request.company ? families.find((item) => item.slug === request.company) : null;
  const resolutionOpids = family
    ? family.members.filter((member) => !member.excluded).map((member) => member.opid)
    : request.opid
      ? [request.opid]
      : null;
  const scopedOpids =
    family && request.opid ? resolutionOpids?.filter((opid) => opid === request.opid) ?? [] : resolutionOpids;
  const resolutionSnapshots = buildResolutionSnapshots(
    filterResolutionCases(resolutionLoad.records, {
      opids: scopedOpids,
      system: request.system || null,
      state: request.state || null,
      yearFrom: request.yearFrom,
      yearTo: request.yearTo,
    }),
  );
  const operator = request.opid ? findOperator(operatorIndex, request.opid) : null;
  const lead = trendsFilterLead(
    request,
    family?.display_name ?? null,
    operator ? operatorSuggestionLabel(operator) : null,
  );
  const selectionEmpty = filtered && trends.enforcementFilings === 0 && trends.incidentFilings === 0;
  const years: number[] = [];
  for (let year = facets.yearMax; year >= facets.yearMin; year -= 1) years.push(year);
  const dataAsOf = trends.dataAsOf ?? facets.dataAsOf;

  return (
    <div className="page">
      <div className="wrap">
        <p className="kicker">PHMSA enforcement and incident filings</p>
        <h1 className="page-title">Trends</h1>
        <p className="lede">
          Proposed and assessed civil penalties, the kinds of cases PHMSA opens, the regulations it cites, and operator incident filings.
        </p>
        <p className="note">Data as of {dataAsOf ?? "the latest PHMSA export"}.</p>
        <p className="source-line">
          Source: PHMSA pipeline enforcement records and operator accident and incident filings. Department of Justice settlements are not included.
        </p>

        <form className="search-box" action="/trends" method="get" aria-label="Filter trends">
          <div className="filter-drawer">
            <input id="trend-filters" className="filter-toggle" type="checkbox" defaultChecked={filtered} />
            <label className="filter-summary" htmlFor="trend-filters">
              Filters
            </label>
            <div className="search-filters">
              <OperatorSearch
                index={operatorIndex}
                opid={request.opid}
                company={request.company}
                families={families
                  .filter((item) => item.members.some((member) => !member.excluded))
                  .map((item) => ({ slug: item.slug, display_name: item.display_name }))
                  .sort((a, b) => a.display_name.localeCompare(b.display_name))}
              />
              <label className="field-label" htmlFor="state">
                State
                <select id="state" className="select" name="state" defaultValue={request.state}>
                  <option value="">All states</option>
                  {facets.states.map((state) => (
                    <option key={state} value={state}>
                      {state}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label" htmlFor="system">
                System type
                <select id="system" className="select" name="system" defaultValue={request.system}>
                  <option value="">All systems</option>
                  {SYSTEM_TYPES.map((system) => (
                    <option key={system} value={system}>
                      {system}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label" htmlFor="from">
                From year
                <select id="from" className="select" name="from" defaultValue={request.yearFrom ?? ""}>
                  <option value="">Any year</option>
                  {years.map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label" htmlFor="to">
                Through year
                <select id="to" className="select" name="to" defaultValue={request.yearTo ?? ""}>
                  <option value="">Any year</option>
                  {years.map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label" htmlFor="cause">
                Cause
                <select id="cause" className="select" name="cause" defaultValue={request.cause}>
                  <option value="">All causes</option>
                  {facets.causes.map((cause) => (
                    <option key={cause} value={cause}>
                      {cause}
                    </option>
                  ))}
                </select>
                <span className="field-help">Incident charts only.</span>
              </label>
              <div className="trend-actions">
                <button className="button" type="submit">
                  Update charts
                </button>
                {filtered ? (
                  <Link className="button button-quiet" href="/trends">
                    Clear
                  </Link>
                ) : null}
              </div>
            </div>
          </div>
        </form>

        {lead || request.cause ? (
          <p className="note">
            {family || operator?.family ? `${lead || family?.display_name || ""}. Operators sharing PHMSA safety programs.` : lead}
            {request.cause ? ` Cause: ${request.cause}.` : ""}
          </p>
        ) : null}

        {selectionEmpty ? (
          <p className="empty-selection">No filings match this selection.</p>
        ) : (
          <>
            <TrendsCharts data={trends} causeLabel={request.cause || null} filtered={filtered} />
            <TrendsResolutionSection snapshots={resolutionSnapshots} />
          </>
        )}
      </div>
    </div>
  );
}
