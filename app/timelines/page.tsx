import type { Metadata } from "next";
import Link from "next/link";
import { Pager } from "@/components/pager";
import { TimelineEventCard } from "@/components/timeline-chain";
import { formatNumber } from "@/lib/format";
import { PAGE_SIZE, parsePage, slicePage } from "@/lib/paging";
import { loadTimelineCatalog } from "@/lib/timelines-data";
import { operatorTimelineHref } from "@/lib/timelines";
import {
  filterTimelineEvents,
  filterTimelineOperators,
  parseTimelineQuery,
  timelineListHref,
} from "@/lib/timeline-search";

export const revalidate = 604800;

export const metadata: Metadata = {
  title: "Incident-to-enforcement timelines",
  description:
    "NRC initial notifications, PHMSA incident reports, and citing enforcement cases on one timeline, using only stored report numbers.",
  alternates: { canonical: "/timelines" },
};

export default async function TimelinesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const catalog = await loadTimelineCatalog();
  const query = parseTimelineQuery(params);
  const matchedEvents = filterTimelineEvents(catalog.events, catalog.searchDocs, query);
  const matchedOperators = filterTimelineOperators(catalog.operators, matchedEvents, query, {
    aliasesByOpid: catalog.aliasesByOpid,
    companyNamesByOpid: catalog.companyNamesByOpid,
  });
  const paged = slicePage(matchedEvents, parsePage(params));
  const coverage = catalog.coverage;
  const searching = query.length > 0;
  const operatorPreview = searching ? matchedOperators.slice(0, 20) : catalog.operators.slice(0, 20);

  return (
    <div className="page">
      <div className="wrap">
        <p className="kicker">Linked public records</p>
        <h1 className="page-title">Incident-to-enforcement timelines</h1>
        <p className="lede">
          PHMSA publishes NRC numbers on incident filings and incident Report_Number values on some enforcement cases. A few
          additional case-to-incident links are verified from the case documents when the structured table omits them. These
          timelines follow those stored and verified links only. Operator name, date, and location are not used to invent a
          connection. A missing step stays visible as a gap. When PHMSA lists an NRC number that does not match the incident,
          the listed number stays visible and the verified NRC report is named. A chain is complete only when every citing
          case is closed. An open citing case, including a Safety Order or Corrective Action Order still being executed under a
          signed Consent Order or Final Order, is shown as open enforcement.
        </p>
        <p className="note">
          Independent public-data tracker, not affiliated with PHMSA. NRC rows are unverified initial notifications.
        </p>
        {catalog.source === "seed" ? (
          <p className="note">This page is reading the bundled sample, not the full archive.</p>
        ) : null}

        <dl className="metrics">
          <div>
            <dt>Complete chains</dt>
            <dd>
              {formatNumber(coverage.completeChains)}
              <span className="metric-qual">NRC report loaded, incident loaded, every citing case closed</span>
            </dd>
          </div>
          <div>
            <dt>Open enforcement</dt>
            <dd>
              {formatNumber(coverage.openEnforcement)}
              <span className="metric-qual">Stored links in place, and at least one citing case still open</span>
            </dd>
          </div>
          <div>
            <dt>Partial chains</dt>
            <dd>
              {formatNumber(coverage.partialChains)}
              <span className="metric-qual">Citing case stored, and a later or earlier step is missing</span>
            </dd>
          </div>
          <div>
            <dt>Citing enforcement cases</dt>
            <dd>
              {formatNumber(coverage.linkedCases)}
              <span className="metric-qual">of {formatNumber(coverage.enforcementCases)} enforcement cases</span>
            </dd>
          </div>
          <div>
            <dt>Cited incident reports</dt>
            <dd>{formatNumber(coverage.citedIncidents)}</dd>
          </div>
        </dl>

        <section className="outcome-block" aria-labelledby="coverage-gaps">
          <h2 id="coverage-gaps">Where the stored links stop</h2>
          <ul className="outcome-notes">
            <li>
              {formatNumber(coverage.incidentMissing)} cited incident{" "}
              {coverage.incidentMissing === 1 ? "report is" : "reports are"} not in the loaded incident archive. Most of those
              filings are from 2001–2009, before the incident files this site loads.
            </li>
            <li>
              {formatNumber(coverage.nrcNumberMissing)} cited incident{" "}
              {coverage.nrcNumberMissing === 1 ? "filing stores" : "filings store"} no NRC report number.
            </li>
            <li>
              {formatNumber(coverage.nrcReportMissing)} cited incident{" "}
              {coverage.nrcReportMissing === 1 ? "filing stores" : "filings store"} an NRC report number whose report is not in
              the loaded NRC archive.
            </li>
            <li>
              {formatNumber(coverage.nrcIncidentWithoutEnforcement)} incident filings store an NRC report number and have no
              enforcement case citing that report number. Those NRC-to-incident links are on the operator timelines. They are not
              counted as complete incident-to-enforcement chains.
            </li>
            <li>
              {formatNumber(coverage.dojLinkedCases)} citing{" "}
              {coverage.dojLinkedCases === 1 ? "case is" : "cases are"} named on PHMSA&apos;s DOJ cases listing.
            </li>
          </ul>
        </section>

        <section className="outcome-block" aria-labelledby="compare-operators">
          <h2 id="compare-operators">Compare two operators</h2>
          <p className="note">
            Comparison uses the same stored links. Assessed penalties stay separate from incident property damage. The two
            figures are not added, and no ratio is drawn between them.
          </p>
          <form className="search-box" action="/timelines/compare" method="get" aria-label="Compare operator timelines">
            <div className="search-filters" style={{ display: "grid" }}>
              <label className="field-label" htmlFor="left">
                First operator
                <select id="left" className="select" name="left" defaultValue={catalog.operators[0]?.opid ?? ""}>
                  {catalog.operators.map((operator) => (
                    <option key={operator.opid} value={operator.opid}>
                      {operator.operator_name} · OpID {operator.opid} · {operator.linkedCases} linked{" "}
                      {operator.linkedCases === 1 ? "case" : "cases"}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label" htmlFor="right">
                Second operator
                <select id="right" className="select" name="right" defaultValue={catalog.operators[1]?.opid ?? ""}>
                  {catalog.operators.map((operator) => (
                    <option key={`r-${operator.opid}`} value={operator.opid}>
                      {operator.operator_name} · OpID {operator.opid} · {operator.linkedCases} linked{" "}
                      {operator.linkedCases === 1 ? "case" : "cases"}
                    </option>
                  ))}
                </select>
              </label>
              <div className="trend-actions">
                <button className="button" type="submit">
                  Compare timelines
                </button>
              </div>
            </div>
          </form>
        </section>

        <section className="outcome-block" aria-labelledby="linked-events">
          <h2 id="linked-events">Events with a citing enforcement case</h2>
          <p className="note">
            Each row is an incident report number cited by PHMSA. Open a row for the NRC, incident, enforcement, and outcome
            steps in date order.
          </p>
          <form className="search-box" action="/timelines" method="get" role="search" aria-label="Search timelines">
            <div className="search-primary">
              <label className="field-label" htmlFor="timeline-search">
                Search timelines
                <input
                  id="timeline-search"
                  className="field"
                  type="search"
                  name="q"
                  defaultValue={query}
                  placeholder="Operator, report number, case, NRC, location, or 49 CFR"
                  autoComplete="off"
                />
              </label>
              <button className="button" type="submit">
                Search
              </button>
            </div>
            {searching ? (
              <p className="note" style={{ marginTop: "0.7rem" }}>
                <Link href="/timelines">Clear search</Link>
              </p>
            ) : null}
          </form>
          <p className="count" style={{ marginTop: "0.85rem" }}>
            {searching
              ? `${formatNumber(matchedEvents.length)} matching ${matchedEvents.length === 1 ? "timeline" : "timelines"}`
              : `${formatNumber(catalog.events.length)} ${catalog.events.length === 1 ? "timeline" : "timelines"}`}
          </p>
          {catalog.events.length === 0 ? (
            <p className="note">No stored enforcement-to-incident links are loaded.</p>
          ) : paged.items.length === 0 ? (
            <p className="note">No timeline matches that search.</p>
          ) : (
            <ul className="timeline-card-list">
              {paged.items.map((event) => (
                <TimelineEventCard key={event.id} event={event} />
              ))}
            </ul>
          )}
          <Pager
            page={paged.page}
            pageSize={PAGE_SIZE}
            total={paged.total}
            label="Timeline pagination"
            hrefFor={(next) => timelineListHref(query, next)}
          />
        </section>

        <section className="outcome-block" aria-labelledby="operator-timelines">
          <h2 id="operator-timelines">Operator timelines</h2>
          <p className="note">
            {searching
              ? `${formatNumber(matchedOperators.length)} ${matchedOperators.length === 1 ? "operator matches" : "operators match"} this search.`
              : `${formatNumber(coverage.operatorsWithLinkedCases)} operators have at least one enforcement case that cites an incident report.`}
          </p>
          {searching && operatorPreview.length === 0 ? (
            <p className="note">No operator timeline matches that search.</p>
          ) : (
            <ul className="timeline-card-list">
              {operatorPreview.map((operator) => (
                <li key={operator.opid}>
                  <Link href={operatorTimelineHref(operator.opid)}>{operator.operator_name}</Link>
                  <span className="note">
                    {" "}
                    · OpID {operator.opid} · {formatNumber(operator.linkedCases)} linked{" "}
                    {operator.linkedCases === 1 ? "case" : "cases"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
