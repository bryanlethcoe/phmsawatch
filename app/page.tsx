import type { Metadata } from "next";
import Link from "next/link";
import { NewsletterForm } from "@/components/newsletter-form";
import { RecordList } from "@/components/record-list";
import { SearchMissLogger } from "@/components/search-miss-logger";
import { getDataset } from "@/lib/data";
import { formatCompactMoney, formatNumber } from "@/lib/format";
import { collectLocations, filterRecords, hasActiveFilters, parseSearchFilters, summarizeRecords } from "@/lib/records";
import { absoluteUrl, siteName } from "@/lib/site";
import { SYSTEM_TYPES } from "@/lib/types";

export const metadata: Metadata = {
  description:
    "Latest PHMSA enforcement actions and gas, hazardous liquid, and LNG incident filings, with operator and 49 CFR citation pages.",
};

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = parseSearchFilters(await searchParams);
  const dataset = await getDataset();
  const filtered = filterRecords(dataset.records, filters);
  const summary = summarizeRecords(dataset.records);
  const locations = collectLocations(dataset.records);
  const active = hasActiveFilters(filters);
  const enforcement = filtered.filter((record) => record.record_type === "enforcement");
  const incidents = filtered.filter((record) => record.record_type === "incident");
  const mixed = filtered;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: siteName,
    url: absoluteUrl("/"),
    description: "Independent tracker of PHMSA enforcement actions and pipeline incident filings.",
    potentialAction: {
      "@type": "SearchAction",
      target: `${absoluteUrl("/")}?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };

  return (
    <div className="page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <SearchMissLogger filters={filters} resultCount={filtered.length} />
      <div className="wrap">
        <p className="kicker">Docket and incident file</p>
        <h1 className="page-title">Enforcement orders and incident filings, in one place.</h1>
        <p className="lede">
          Enforcement orders and incident filings for gas, hazardous liquid, and LNG.
        </p>

        <dl className="metrics">
          <div>
            <dt>Enforcement cases</dt>
            <dd>{formatNumber(summary.enforcement)}</dd>
          </div>
          <div>
            <dt>Incident / accident filings</dt>
            <dd>{formatNumber(summary.incident)}</dd>
          </div>
          <div>
            <dt>Tracked operators</dt>
            <dd>{formatNumber(summary.operators)}</dd>
          </div>
          <div>
            <dt>Proposed penalties</dt>
            <dd>{formatCompactMoney(summary.proposed_penalty)}</dd>
          </div>
        </dl>

        <form className="search-box" action="/" method="get" role="search" aria-label="Search filings">
          <div className="search-primary">
            <label className="field-label" htmlFor="q">
              Search
              <input
                id="q"
                className="field"
                name="q"
                defaultValue={filters.q}
                placeholder="Operator or case number"
              />
            </label>
            <button className="button" type="submit">
              Search
            </button>
          </div>
          <div className="filter-drawer">
            <input id="show-filters" className="filter-toggle" type="checkbox" defaultChecked={active} />
            <label className="filter-summary" htmlFor="show-filters">
              Filters
            </label>
            <div className="search-filters">
            <label className="field-label" htmlFor="type">
              Record type
              <select id="type" className="select" name="type" defaultValue={filters.recordType}>
                <option value="all">All</option>
                <option value="enforcement">Enforcement</option>
                <option value="incident">Incident</option>
              </select>
            </label>
            <label className="field-label" htmlFor="system">
              System type
              <select id="system" className="select" name="system" defaultValue={filters.systemType}>
                <option value="">All systems</option>
                {SYSTEM_TYPES.map((system) => (
                  <option key={system} value={system}>
                    {system}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-label" htmlFor="cfr">
              49 CFR section
              <input id="cfr" className="field" name="cfr" defaultValue={filters.cfr} placeholder="192.615" />
            </label>
            <label className="field-label" htmlFor="loc">
              State / region
              <select id="loc" className="select" name="loc" defaultValue={filters.location}>
                <option value="">All states & regions</option>
                <optgroup label="Region">
                  {locations.regions.map((region) => (
                    <option key={region} value={region}>
                      {region}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="State">
                  {locations.states.map((state) => (
                    <option key={state} value={state}>
                      {state}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
            </div>
          </div>
          {active ? (
            <p className="note" style={{ marginTop: "0.7rem" }}>
              <Link href="/">Clear filters</Link>
            </p>
          ) : null}
        </form>

        {active || filters.recordType !== "all" ? (
          <section aria-labelledby="results-heading">
            <div className="section-head">
              <h2 id="results-heading">{filtered.length === 0 ? "No matching filings" : "Matching filings"}</h2>
              <span className="count">{filtered.length}</span>
            </div>
            <RecordList records={filtered} empty="Nothing in the current dataset matches those filters." />
          </section>
        ) : (
          <>
            <section className="home-latest" aria-labelledby="latest-heading">
              <div className="section-head">
                <h2 id="latest-heading">Latest filings</h2>
                <span className="count">{mixed.length}</span>
              </div>
              <RecordList records={mixed.slice(0, 12)} />
              <p className="note" style={{ marginTop: "0.7rem" }}>
                <Link href="/?type=enforcement">All {enforcement.length} enforcement actions</Link>
                {" · "}
                <Link href="/?type=incident">All {incidents.length} incident filings</Link>
              </p>
            </section>
            <div className="home-columns">
              <section aria-labelledby="enforcement-heading">
                <div className="section-head">
                  <h2 id="enforcement-heading">Latest enforcement</h2>
                  <span className="count">{enforcement.length}</span>
                </div>
                <RecordList records={enforcement} />
              </section>
              <section aria-labelledby="incident-heading">
                <div className="section-head">
                  <h2 id="incident-heading">Latest incidents</h2>
                  <span className="count">{incidents.length}</span>
                </div>
                <RecordList records={incidents} />
              </section>
            </div>
          </>
        )}

        <p className="source-line">
          {dataset.source === "postgres"
            ? "Reading the live database."
            : "Reading the bundled public dataset. Connect DATABASE_URL and run the seed to switch this view to Postgres."}{" "}
          Enforcement source data as of 12/02/2026; incident files as of 2026-11-30.
        </p>

        <section className="panel" style={{ marginTop: "2rem" }} aria-labelledby="newsletter-heading">
          <p className="kicker">Tuesday digest</p>
          <h2 id="newsletter-heading" className="page-title" style={{ fontSize: "1.6rem" }}>
            Five filings, once a week.
          </h2>
          <p className="lede">A short list of new enforcement actions and incident reports, with links back to the record pages.</p>
          <div style={{ marginTop: "0.9rem", maxWidth: "36rem" }}>
            <NewsletterForm compact />
          </div>
        </section>
      </div>
    </div>
  );
}
