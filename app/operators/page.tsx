import type { Metadata } from "next";
import Link from "next/link";
import { OperatorIndex } from "@/components/operator-index";
import { Pager } from "@/components/pager";
import { getOperatorDirectory } from "@/lib/data";
import { formatCompactMoney, formatDate, formatNumber } from "@/lib/format";
import { aggregatePenaltyText } from "@/lib/penalty";
import { PAGE_SIZE, pageHref, parsePage } from "@/lib/paging";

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
  const rawQuery = params.q;
  const q = (Array.isArray(rawQuery) ? rawQuery[0] : rawQuery ?? "").trim().slice(0, 200);
  const directory = await getOperatorDirectory(q, parsePage(params));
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
          {directory.query ? (
            <p className="note" style={{ marginTop: "0.7rem" }}>
              <Link href="/operators">Clear search</Link>
            </p>
          ) : null}
        </form>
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
          hrefFor={(next) => pageHref("/operators", directory.query ? { q: directory.query } : {}, next)}
        />
      </div>
    </div>
  );
}
