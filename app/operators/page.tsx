import type { Metadata } from "next";
import Link from "next/link";
import { CompanyField } from "@/components/company-field";
import { OperatorIndex } from "@/components/operator-index";
import { Pager } from "@/components/pager";
import { companyChoices, companyScope } from "@/lib/company-read";
import { getOperatorDirectory } from "@/lib/data";
import { EnforcementBlock, IncidentDamageLine } from "@/components/incident-damage";
import { formatCompactMoney, formatDate, formatMoney, formatNumber } from "@/lib/format";
import { aggregatePenaltyText, assessedHomeQualifier } from "@/lib/penalty";
import { PAGE_SIZE, pageHref, parsePage } from "@/lib/paging";
import { parseSearchFilters } from "@/lib/records";

export const metadata: Metadata = {
  title: "Operators",
  description: "Pipeline operators tracked by PHMSA Watch, sorted by enforcement and incident activity.",
  alternates: { canonical: "/operators" },
};

export default async function OperatorsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filters = parseSearchFilters(params);
  const scope = filters.company ? await companyScope(filters.company) : null;
  const [directory, companies] = await Promise.all([
    getOperatorDirectory(filters.q, parsePage(params), scope ? scope.opids : null),
    companyChoices(),
  ]);
  const totals = directory.filterTotals;
  const operators = directory.operators.map((operator) => ({
    opid: operator.opid,
    operator_name: operator.operator_name,
    enforcement_count: operator.enforcement_count,
    incident_count: operator.incident_count,
    system_types: operator.system_types,
    proposedLabel:
      aggregatePenaltyText(operator.proposed_penalty, operator.assessed_penalty, operator.assessed_cases, formatCompactMoney) ??
      "",
    latestLabel: operator.latest_date ? formatDate(operator.latest_date) : "",
  }));

  return (
    <div className="page">
      <div className="wrap">
        <p className="kicker">Operator index</p>
        <h1 className="page-title">Operators</h1>
        <p className="lede">
          Each page gathers that operator’s enforcement history — cases, penalties, and cited 49 CFR sections — next to its incident and accident filings.
        </p>
        <form className="search-box" action="/operators" method="get" role="search" aria-label="Find an operator">
          <div className="search-primary">
            <label className="field-label" htmlFor="operator-search">
              Find an operator
              <input
                id="operator-search"
                className="field"
                name="q"
                defaultValue={directory.query}
                placeholder="Name, OpID, state, or system"
              />
            </label>
            <button className="button" type="submit">
              Search
            </button>
          </div>
          <div className="search-filters" style={{ display: "grid", marginTop: "0.75rem" }}>
            <CompanyField id="operator-company" companies={companies} value={filters.company} />
          </div>
          {directory.query || filters.company ? (
            <p className="note" style={{ marginTop: "0.7rem" }}>
              <Link href="/operators">Clear filters</Link>
            </p>
          ) : null}
        </form>
        {totals ? (
          <>
            <p className="kicker" style={{ marginTop: "1rem" }}>
              For this filter
            </p>
            {scope?.displayName ? <p className="note">{scope.displayName}: operators sharing PHMSA safety programs.</p> : null}
            <dl className="metrics">
              <div>
                <dt>Operators</dt>
                <dd>{formatNumber(totals.operators)}</dd>
              </div>
              <div>
                <dt>Enforcement cases</dt>
                <dd>{formatNumber(totals.enforcement)}</dd>
              </div>
              <div>
                <dt>Incident / accident filings</dt>
                <dd>{formatNumber(totals.incident)}</dd>
              </div>
            </dl>
            <div className="figure-groups">
              <EnforcementBlock>
                <dl className="metrics">
                  <div>
                    <dt>Proposed penalties</dt>
                    <dd>{formatCompactMoney(totals.proposed)}</dd>
                  </div>
                  <div>
                    <dt>Assessed civil penalties</dt>
                    <dd title={formatMoney(totals.assessed)}>
                      {formatCompactMoney(totals.assessed)}
                      <span className="metric-qual">
                        {assessedHomeQualifier({
                          assessed: totals.assessed,
                          proposed: totals.proposed,
                          cases: totals.assessedCases,
                          since: null,
                        })}
                      </span>
                    </dd>
                  </div>
                </dl>
              </EnforcementBlock>
              <IncidentDamageLine
                amount={totals.propertyDamage}
                incidents={totals.propertyDamageIncidents}
                incidentFilings={totals.incident}
              />
            </div>
          </>
        ) : null}
        <p className="count" style={{ marginTop: "0.85rem" }}>
          {formatNumber(directory.total)} operators, sorted by filing activity
        </p>
        <div style={{ marginTop: "0.35rem" }}>
          <OperatorIndex operators={operators} />
        </div>
        <Pager
          page={directory.page}
          pageSize={PAGE_SIZE}
          total={directory.total}
          hrefFor={(next) =>
            pageHref("/operators", { q: directory.query || undefined, company: filters.company || undefined }, next)
          }
        />
      </div>
    </div>
  );
}
