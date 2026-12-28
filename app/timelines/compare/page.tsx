import type { Metadata } from "next";
import Link from "next/link";
import { formatMoney, formatNumber } from "@/lib/format";
import { isOperatorOpid } from "@/lib/detail-params";
import { loadOperatorTimeline, loadTimelineCatalog } from "@/lib/timelines-data";
import { operatorTimelineHref, type OperatorTimelineStats } from "@/lib/timelines";

export const metadata: Metadata = {
  title: "Compare operator timelines",
  description: "Side-by-side counts of stored NRC, incident, and enforcement links for two PHMSA operators.",
  alternates: { canonical: "/timelines/compare" },
  robots: { index: false, follow: true },
};

export default async function CompareTimelinesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const catalog = await loadTimelineCatalog();
  const leftId = readOpid(params.left) ?? catalog.operators[0]?.opid ?? "";
  const rightId = readOpid(params.right) ?? catalog.operators[1]?.opid ?? "";
  const [left, right] = await Promise.all([
    leftId ? loadOperatorTimeline(leftId) : Promise.resolve(null),
    rightId ? loadOperatorTimeline(rightId) : Promise.resolve(null),
  ]);

  return (
    <div className="page">
      <div className="wrap">
        <p className="crumbs">
          <Link href="/timelines">Timelines</Link>
          {" / "}
          <span>Compare</span>
        </p>
        <p className="kicker">Stored links only</p>
        <h1 className="page-title">Compare operator timelines</h1>
        <p className="lede">
          Each column counts chains built from stored NRC report numbers and PHMSA Report_Number values. Assessed penalties and
          incident property damage stay in separate rows.
        </p>

        <form className="search-box" action="/timelines/compare" method="get" aria-label="Choose operators to compare">
          <div className="search-filters" style={{ display: "grid" }}>
            <OperatorSelect id="left" name="left" value={leftId} operators={catalog.operators} />
            <OperatorSelect id="right" name="right" value={rightId} operators={catalog.operators} />
            <div className="trend-actions">
              <button className="button" type="submit">
                Update comparison
              </button>
            </div>
          </div>
        </form>

        {!left || !right ? (
          <p className="note">Choose two operators that have stored filings.</p>
        ) : (
          <div className="table-scroll">
            <table className="trend-table">
              <caption className="sr-only">Operator timeline comparison</caption>
              <thead>
                <tr>
                  <th>Measure</th>
                  <th>
                    <Link href={operatorTimelineHref(left.opid)}>{left.operator_name}</Link>
                  </th>
                  <th>
                    <Link href={operatorTimelineHref(right.opid)}>{right.operator_name}</Link>
                  </th>
                </tr>
              </thead>
              <tbody>
                <CompareRow label="Complete chains" left={formatNumber(left.stats.completeChains)} right={formatNumber(right.stats.completeChains)} />
                <CompareRow label="Open enforcement" left={formatNumber(left.stats.openEnforcement)} right={formatNumber(right.stats.openEnforcement)} />
                <CompareRow label="Partial chains" left={formatNumber(left.stats.partialChains)} right={formatNumber(right.stats.partialChains)} />
                <CompareRow label="Citing enforcement cases" left={formatNumber(left.stats.linkedCases)} right={formatNumber(right.stats.linkedCases)} />
                <CompareRow
                  label="NRC-linked incidents with no citing case"
                  left={formatNumber(left.stats.nrcIncidentWithoutEnforcement)}
                  right={formatNumber(right.stats.nrcIncidentWithoutEnforcement)}
                />
                <CompareRow
                  label="Median days, NRC received to incident date"
                  left={daysCell(left.stats.medianDaysNrcToIncident, left.stats.nrcToIncidentCount)}
                  right={daysCell(right.stats.medianDaysNrcToIncident, right.stats.nrcToIncidentCount)}
                />
                <CompareRow
                  label="Median days, incident date to first citing case"
                  left={daysCell(left.stats.medianDaysIncidentToCase, left.stats.incidentToCaseCount)}
                  right={daysCell(right.stats.medianDaysIncidentToCase, right.stats.incidentToCaseCount)}
                />
                <CompareRow
                  label="Assessed civil penalties on citing cases"
                  left={moneyCell(left.stats.assessed, left.stats.assessedCases, "case")}
                  right={moneyCell(right.stats.assessed, right.stats.assessedCases, "case")}
                />
                <CompareRow
                  label="Property damage on cited incident filings"
                  left={moneyCell(left.stats.propertyDamage, left.stats.propertyDamageIncidents, "incident")}
                  right={moneyCell(right.stats.propertyDamage, right.stats.propertyDamageIncidents, "incident")}
                />
                <CompareRow label="Citing case types" left={typeCell(left.stats)} right={typeCell(right.stats)} />
              </tbody>
            </table>
          </div>
        )}
        <p className="note">
          Median days use stored dates only. A chain missing either date is left out of that median. Property damage is the
          amount stored on the incident filing. It is not a civil penalty.
        </p>
      </div>
    </div>
  );
}

function OperatorSelect({
  id,
  name,
  value,
  operators,
}: {
  id: string;
  name: string;
  value: string;
  operators: { opid: string; operator_name: string; linkedCases: number }[];
}) {
  return (
    <label className="field-label" htmlFor={id}>
      {name === "left" ? "First operator" : "Second operator"}
      <select id={id} className="select" name={name} defaultValue={value}>
        {operators.map((operator) => (
          <option key={`${name}-${operator.opid}`} value={operator.opid}>
            {operator.operator_name} · OpID {operator.opid}
          </option>
        ))}
      </select>
    </label>
  );
}

function CompareRow({ label, left, right }: { label: string; left: string; right: string }) {
  return (
    <tr>
      <td>{label}</td>
      <td>{left}</td>
      <td>{right}</td>
    </tr>
  );
}

function readOpid(value: string | string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const opid = (raw ?? "").trim();
  return isOperatorOpid(opid) ? opid : null;
}

function daysCell(value: number | null, count: number): string {
  if (value == null || count === 0) return "—";
  return `${formatNumber(value)} days · ${formatNumber(count)} ${count === 1 ? "chain" : "chains"}`;
}

function moneyCell(amount: number, count: number, noun: string): string {
  if (count === 0) return "None stored";
  return `${formatMoney(amount)} across ${formatNumber(count)} ${count === 1 ? noun : `${noun}s`}`;
}

function typeCell(stats: OperatorTimelineStats): string {
  if (stats.caseTypes.length === 0) return "None stored";
  return stats.caseTypes.map((item) => `${item.label} ${formatNumber(item.cases)}`).join(" · ");
}
