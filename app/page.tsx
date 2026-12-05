import type { Metadata } from "next";
import Link from "next/link";
import { NewsletterForm } from "@/components/newsletter-form";
import { NrcDisclaimer } from "@/components/nrc-disclaimer";
import { Pager } from "@/components/pager";
import { RecordList } from "@/components/record-list";
import { SearchMissLogger } from "@/components/search-miss-logger";
import { YearField } from "@/components/year-field";
import { CompanyField } from "@/components/company-field";
import { companyChoices, companyScope } from "@/lib/company-read";
import { getHomeDocket } from "@/lib/data";
import { IncidentDamageLine, EnforcementBlock } from "@/components/incident-damage";
import { formatCompactMoney, formatMoney, formatNumber } from "@/lib/format";
import { assessedHomeQualifier } from "@/lib/penalty";
import { PAGE_SIZE, pageHref, parsePage } from "@/lib/paging";
import { filterQuery, hasActiveFilters, parseSearchFilters } from "@/lib/records";
import { absoluteUrl, siteName } from "@/lib/site";
import { SYSTEM_TYPES } from "@/lib/types";

export const metadata: Metadata = {
  description:
    "Latest PHMSA enforcement actions and gas, hazardous liquid, and LNG incident filings.",
};

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filters = parseSearchFilters(params);
  const page = parsePage(params);
  const [docket, companies, scope] = await Promise.all([
    getHomeDocket(filters, page),
    companyChoices(),
    filters.company ? companyScope(filters.company) : Promise.resolve(null),
  ]);
  const summary = docket.summary;
  const active = hasActiveFilters(filters);
  const query = filterQuery(filters);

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
      <SearchMissLogger filters={filters} resultCount={docket.total} />
      <div className="wrap">
        <p className="kicker">Docket and incident file</p>
        <h1 className="page-title">Enforcement orders and incident filings.</h1>
        <p className="lede">PHMSA enforcement orders and operator incident filings. NRC initial notifications are a separate list.</p>

        {active ? <p className="kicker">For this filter</p> : null}
        {scope?.displayName ? (
          <p className="note">{scope.displayName}: operators sharing PHMSA safety programs.</p>
        ) : null}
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
        </dl>
        <div className="figure-groups">
          <EnforcementBlock>
            <dl className="metrics">
              <div>
                <dt>Proposed penalties</dt>
                <dd>{formatCompactMoney(summary.proposed_penalty)}</dd>
              </div>
              <div>
                <dt>Assessed civil penalties</dt>
                <dd title={formatMoney(summary.assessed_penalty)}>
                  {formatCompactMoney(summary.assessed_penalty)}
                  <span className="metric-qual">
                    {assessedHomeQualifier({
                      assessed: summary.assessed_penalty,
                      proposed: summary.proposed_penalty,
                      cases: summary.assessed_cases,
                      since: summary.assessed_since,
                    })}
                  </span>
                  <span className="metric-qual">
                    The percentage compares assessed penalties with all proposed penalties, including open cases that have no
                    assessment yet.
                  </span>
                </dd>
              </div>
            </dl>
          </EnforcementBlock>
          <IncidentDamageLine
            amount={summary.property_damage}
            incidents={summary.property_damage_incidents}
            incidentFilings={summary.incident}
          />
        </div>

        <form className="search-box" action="/" method="get" role="search" aria-label="Search filings">
          <div className="search-primary">
            <label className="field-label" htmlFor="q">
              Search
              <input
                id="q"
                className="field"
                name="q"
                defaultValue={filters.q}
                placeholder="Operator, case, or NRC number"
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
                  <option value="all">PHMSA filings</option>
                  <option value="enforcement">PHMSA enforcement</option>
                  <option value="incident">PHMSA incident</option>
                  <option value="nrc">NRC notification</option>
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
              <YearField id="year" years={docket.years} value={filters.year} />
              <label className="field-label" htmlFor="cfr">
                49 CFR section
                <input id="cfr" className="field" name="cfr" defaultValue={filters.cfr} placeholder="192.615" />
              </label>
              <CompanyField id="company" companies={companies} value={filters.company} />
              <label className="field-label" htmlFor="loc">
                State / region
                <select id="loc" className="select" name="loc" defaultValue={filters.location}>
                  <option value="">All states & regions</option>
                  <optgroup label="Region">
                    {docket.locations.regions.map((region) => (
                      <option key={region} value={region}>
                        {region}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="State">
                    {docket.locations.states.map((state) => (
                      <option key={state} value={state}>
                        {state}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </label>
              <label className="field-label" htmlFor="linked">
                Links
                <span className="select" style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                  <input id="linked" name="linked" type="checkbox" value="1" defaultChecked={filters.linked} />
                  Linked case or incident
                </span>
              </label>
            </div>
          </div>
          {active ? (
            <p className="note" style={{ marginTop: "0.7rem" }}>
              <Link href="/">Clear filters</Link>
            </p>
          ) : null}
        </form>

        <section aria-labelledby="results-heading">
          {filters.recordType === "nrc" || docket.nrcMatched > 0 ? <NrcDisclaimer /> : null}
          <div className="section-head">
            <h2 id="results-heading">{docket.total === 0 ? "No matching filings" : active ? "Matching filings" : "Latest filings"}</h2>
            <span className="count">{formatNumber(docket.total)}</span>
          </div>
          <RecordList records={docket.records} empty="Nothing in the current dataset matches those filters." />
          <Pager page={docket.page} pageSize={PAGE_SIZE} total={docket.total} hrefFor={(next) => pageHref("/", query, next)} />
          {!active ? (
            <p className="note" style={{ marginTop: "0.7rem" }}>
              <Link href="/?type=enforcement">All {formatNumber(summary.enforcement)} enforcement actions</Link>
              {" · "}
              <Link href="/?type=incident">All {formatNumber(summary.incident)} PHMSA incident filings</Link>
              {" · "}
              <Link href="/?type=nrc">All {formatNumber(summary.nrc)} NRC initial notifications</Link>
            </p>
          ) : null}
        </section>

        <p className="source-line">
          {docket.source === "seed"
            ? "Reading the bundled public dataset. Connect DATABASE_URL and run the seed to switch PHMSA filings to Postgres."
            : docket.source === "mixed"
              ? "PHMSA filings are read from the live database. NRC initial notifications are the bundled CY26 oil-and-gas extract until that table is loaded."
              : "Reading the live database."}{" "}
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
