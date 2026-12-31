import type { Metadata } from "next";
import Link from "next/link";
import { CaseResolutionSection } from "@/components/case-resolution";
import {
  buildResolutionSnapshots,
  filterResolutionCases,
  parseResolutionKind,
  type ResolutionKind,
} from "@/lib/case-resolution";
import { loadResolutionCases } from "@/lib/case-resolution-data";
import { listDojCases } from "@/lib/doj";
import { loadOutcomeCases } from "@/lib/outcomes-data";
import {
  OUTCOME_LABELS,
  buildOutcomesSnapshot,
  filterOutcomesByOpenedYear,
  isOutcomesYearFiltered,
  outcomesYearFacets,
  outcomesYearLead,
  parseOutcomesYearFilter,
  type NamedCase,
  type OutcomesSnapshot,
} from "@/lib/outcomes";
import { formatCompactMoney, formatDate, formatMoney, formatNumber } from "@/lib/format";

export const revalidate = 604800;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const params = await searchParams;
  const queried = Boolean(
    (Array.isArray(params.from) ? params.from[0] : params.from)?.trim() ||
      (Array.isArray(params.to) ? params.to[0] : params.to)?.trim() ||
      (Array.isArray(params.cases) ? params.cases[0] : params.cases)?.trim(),
  );
  return {
    title: "Enforcement outcomes",
    description:
      "What PHMSA enforcement cases show after a proposed civil penalty: assessed amounts, reductions, withdrawals, time to close, and regional patterns.",
    alternates: { canonical: "/outcomes" },
    robots: queried ? { index: false, follow: true } : { index: true, follow: true },
  };
}

export default async function OutcomesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const loaded = await loadOutcomeCases();
  const resolutionLoad = await loadResolutionCases();
  const doj = await listDojCases();
  const facets = outcomesYearFacets(loaded.records);
  const filter = parseOutcomesYearFilter(params, facets);
  const years = [...new Set([...facets.years, filter.yearFrom, filter.yearTo].filter((year): year is number => year != null))].sort(
    (a, b) => b - a,
  );
  const filtered = isOutcomesYearFiltered(filter);
  const scoped = filterOutcomesByOpenedYear(loaded.records, filter);
  const data = buildOutcomesSnapshot(scoped.records, loaded.source, doj.cases);
  const unfilteredAsOf = buildOutcomesSnapshot(loaded.records, loaded.source, doj.cases).dataAsOf;
  const lead = outcomesYearLead(filter);
  const selectedKind = parseResolutionKind(Array.isArray(params.cases) ? params.cases[0] : params.cases);
  const resolutionSnapshots = buildResolutionSnapshots(
    filterResolutionCases(resolutionLoad.records, { yearFrom: filter.yearFrom, yearTo: filter.yearTo }),
  );

  return (
    <div className="page">
      <div className="wrap">
        <p className="kicker">PHMSA enforcement cases</p>
        <h1 className="page-title">Enforcement outcomes</h1>
        <p className="lede">
          What the stored PHMSA records show after a case is opened: the proposed civil penalty, the assessed penalty, reductions,
          withdrawals, closure, and how long closed cases took. Regional figures use the PHMSA region stored on each enforcement
          case. The year filter uses the year each case was opened.
        </p>
        <p className="note">
          Data as of {data.dataAsOf ?? unfilteredAsOf ?? "the latest loaded PHMSA export"}. Independent public-data tracker, not
          affiliated with PHMSA.
        </p>
        <p className="source-line">
          Source: PHMSA pipeline enforcement records. Department of Justice settlements are listed separately and are not added to
          assessed totals. Incident reported costs are not included.
        </p>

        {data.source === "seed" ? (
          <p className="note">
            This preview is reading the bundled sample of {formatNumber(loaded.records.length)} enforcement cases, not the full
            archive.
          </p>
        ) : null}

        <form
          key={`${filter.yearFrom ?? "any"}-${filter.yearTo ?? "any"}`}
          className="search-box"
          action="/outcomes"
          method="get"
          aria-label="Filter outcomes by year opened"
        >
          <div className="search-filters" style={{ display: "grid" }}>
            <label className="field-label" htmlFor="from">
              From year opened
              <select id="from" className="select" name="from" defaultValue={filter.yearFrom ?? ""}>
                <option value="">Any year</option>
                {years.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-label" htmlFor="to">
              Through year opened
              <select id="to" className="select" name="to" defaultValue={filter.yearTo ?? ""}>
                <option value="">Any year</option>
                {years.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </label>
            <div className="trend-actions">
              <button className="button" type="submit">
                Update outcomes
              </button>
              {filtered ? (
                <Link className="button button-quiet" href="/outcomes">
                  Clear
                </Link>
              ) : null}
            </div>
          </div>
        </form>
        {lead ? <p className="note">{lead}</p> : null}
        {filtered && scoped.omittedUndated > 0 ? (
          <p className="note">
            {formatNumber(scoped.omittedUndated)}{" "}
            {scoped.omittedUndated === 1 ? "case has" : "cases have"} no opened date and{" "}
            {scoped.omittedUndated === 1 ? "is" : "are"} left out of this year range.
          </p>
        ) : null}
        {filtered && data.enforcementCases === 0 ? <p className="empty-selection">No enforcement cases match this year range.</p> : null}

        <dl className="metrics">
          <div>
            <dt>Enforcement cases</dt>
            <dd>{formatNumber(data.enforcementCases)}</dd>
          </div>
          <div>
            <dt>Cases with a proposed penalty</dt>
            <dd>{formatNumber(data.proposedCases)}</dd>
          </div>
          <div>
            <dt>Proposed penalties</dt>
            <dd title={formatMoney(data.proposed)}>{formatCompactMoney(data.proposed)}</dd>
          </div>
          <div>
            <dt>Assessed civil penalties</dt>
            <dd title={formatMoney(data.assessed)}>
              {formatCompactMoney(data.assessed)}
              <span className="metric-qual">
                across {formatNumber(data.assessedCases)} {data.assessedCases === 1 ? "case" : "cases"}
                {data.percent ? ` · ${data.percent} vs proposed` : ""} · DOJ settlements excluded
              </span>
              <span className="metric-qual">
                The percentage compares assessed penalties with all proposed penalties, including open cases that have no
                assessment yet.
              </span>
            </dd>
          </div>
        </dl>

        <p className="note" style={{ marginTop: "0.8rem" }}>
          Collected penalties total {formatMoney(data.collected)} across {formatNumber(data.collectedCases)}{" "}
          {data.collectedCases === 1 ? "case" : "cases"} with a collected amount in the source. Collected is a separate stored
          field from assessed.
        </p>

        <section className="outcome-block" aria-labelledby="penalty-outcomes">
          <h2 id="penalty-outcomes">What happened to proposed penalties</h2>
          <p className="note">
            These rows cover cases with a proposed civil penalty, plus any case that stores an assessed amount or a withdrawal.
            Warning letters, notices of amendment, and other cases with no proposed penalty stay out of this table. Case pages use
            the same words: Assessed, Assessed $0, and Withdrawn, no penalty.
          </p>
          <TableScrollHint />
          <div className="table-scroll">
            <table className="trend-table">
              <caption className="sr-only">Proposed-penalty outcomes</caption>
              <thead>
                <tr>
                  <th>Outcome</th>
                  <th>Cases</th>
                  <th>Proposed</th>
                  <th>Assessed</th>
                  <th>Median days to close</th>
                </tr>
              </thead>
              <tbody>
                {data.outcomes.map((bucket) => (
                  <tr key={bucket.key}>
                    <td>{bucket.label}</td>
                    <td>{formatNumber(bucket.cases)}</td>
                    <td>{formatMoney(bucket.proposed)}</td>
                    <td>{bucket.assessedCases > 0 ? formatMoney(bucket.assessed) : "—"}</td>
                    <td>{formatDays(bucket.medianDaysToClose, bucket.closedWithDays)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <CaseResolutionSection
          snapshots={resolutionSnapshots}
          selected={selectedKind}
          hrefForKind={(kind) => outcomesResolutionHref(kind, filter)}
          sourceNote={
            resolutionLoad.source === "seed"
              ? "Resolution counts on this preview use the bundled sample, not the full archive."
              : null
          }
        />

        <section className="outcome-block" aria-labelledby="time-to-close">
          <h2 id="time-to-close">Time to close</h2>
          <p className="note">
            Days run from the stored opened date to the stored closed date. A case missing either date is left out of the median
            and counted in the coverage note below.
          </p>
          <dl className="metrics">
            <div>
              <dt>Closed cases</dt>
              <dd>
                {formatNumber(data.closedCases)}
                <span className="metric-qual">{formatNumber(data.openCases)} still open</span>
              </dd>
            </div>
            <div>
              <dt>Median days to close</dt>
              <dd>
                {formatDays(data.medianDaysToClose, data.closedWithDays)}
                <span className="metric-qual">
                  {formatNumber(data.closedWithDays)} closed cases with both dates
                </span>
              </dd>
            </div>
            <div>
              <dt>Median days, proposed-penalty cases</dt>
              <dd>
                {formatDays(data.medianDaysToCloseProposed, data.closedProposedWithDays)}
                <span className="metric-qual">
                  {formatNumber(data.closedProposedWithDays)} closed cases with a proposed penalty and both dates
                </span>
              </dd>
            </div>
            <div>
              <dt>Median days still open</dt>
              <dd>
                {formatDays(data.medianDaysOpenProposed, data.openProposedWithDays)}
                <span className="metric-qual">
                  Open cases with a proposed penalty and no assessed amount, counted through the data-as-of date
                </span>
              </dd>
            </div>
          </dl>
        </section>

        <section className="outcome-block" aria-labelledby="regional-patterns">
          <h2 id="regional-patterns">Regional patterns</h2>
          <p className="note">
            Region is the PHMSA office stored on the enforcement case. It is not inferred from the incident state. Headquarters
            appears when the source stores that region. The assessed percentage in each row compares that region&apos;s assessed
            total with all of its proposed penalties, including open cases. Pending proposed is the proposed civil penalty on the
            same cases counted in Not yet assessed.
          </p>
          <TableScrollHint />
          <div className="table-scroll">
            <table className="trend-table">
              <caption className="sr-only">Enforcement outcomes by PHMSA region</caption>
              <thead>
                <tr>
                  <th>Region</th>
                  <th>Cases</th>
                  <th>Proposed cases</th>
                  <th>Proposed</th>
                  <th>Assessed</th>
                  <th>Reduced</th>
                  <th>Assessed $0</th>
                  <th>Withdrawn</th>
                  <th>Not yet assessed</th>
                  <th>Pending proposed</th>
                  <th>Median days to close</th>
                </tr>
              </thead>
              <tbody>
                {data.regions.map((region) => (
                  <tr key={region.region}>
                    <td>{region.region}</td>
                    <td>{formatNumber(region.cases)}</td>
                    <td>{formatNumber(region.proposedCases)}</td>
                    <td>{formatMoney(region.proposed)}</td>
                    <td>
                      {region.assessedCases > 0 ? (
                        <>
                          {formatMoney(region.assessed)}
                          {region.percent ? ` (${region.percent})` : ""}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>{formatNumber(region.reduced)}</td>
                    <td>{formatNumber(region.assessedZero)}</td>
                    <td>{formatNumber(region.withdrawn)}</td>
                    <td>{formatNumber(region.notYetAssessed)}</td>
                    <td>{formatMoney(region.pendingProposed)}</td>
                    <td>{formatDays(region.medianDaysToCloseProposed, region.closedProposedWithDays)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="note" style={{ marginTop: "0.55rem" }}>
            Median days to close in this table uses closed cases that stored a proposed penalty.
          </p>
          {data.coverage.positiveAssessedWithoutProposed > 0 ? (
            <p className="note">
              {formatNumber(data.coverage.positiveAssessedWithoutProposed)}{" "}
              {data.coverage.positiveAssessedWithoutProposed === 1 ? "case stores" : "cases store"} a positive assessed amount and
              no proposed penalty above $0. Those assessed amounts stay in the assessed totals, so a regional assessed figure can
              exceed that region&apos;s proposed total.
            </p>
          ) : null}
          {data.coverage.assessedZeroWithoutProposed > 0 ? (
            <p className="note">
              {formatNumber(data.coverage.assessedZeroWithoutProposed)}{" "}
              {data.coverage.assessedZeroWithoutProposed === 1 ? "case stores" : "cases store"} Assessed $0 and no proposed penalty
              above $0. {data.coverage.assessedZeroWithoutProposed === 1 ? "That case is" : "Those cases are"} counted in the
              Assessed $0 row.
            </p>
          ) : null}
        </section>

        <section className="outcome-block" aria-labelledby="reduction-basis">
          <h2 id="reduction-basis">Reduction basis</h2>
          <ReductionBasis data={data} />
        </section>

        <CaseTable
          id="largest-reductions"
          title="Largest reductions"
          note="Closed or assessed cases whose stored assessed amount is below the proposed penalty. The dollar drop is proposed minus assessed."
          rows={data.largestReductions}
          empty="No stored case has both a proposed penalty and a lower assessed amount."
          showDays
        />
        <CaseTable
          id="withdrawn-cases"
          title="Withdrawn penalties"
          note="Cases classified as withdrawn from a stored withdrawn date, a resolution type that names a withdrawal, or the case-page rule for a closed proposed penalty with no assessed amount. A case stays in this list when PHMSA withdrew it. If PHMSA's DOJ cases listing names that case, the row says so and shows the listed civil penalty. That amount is not added to assessed totals."
          rows={data.withdrawnCases}
          empty="No loaded case is classified as withdrawn."
          showWithdrawnDate
        />
        <CaseTable
          id="still-open"
          title="Longest-open proposed penalties"
          note="Open cases with a proposed penalty and no assessed amount. Days open run from the opened date through the data-as-of date."
          rows={data.longestOpen}
          empty="No open case currently stores a proposed penalty without an assessment."
          showDays
        />

        <section className="outcome-block" aria-labelledby="source-coverage">
          <h2 id="source-coverage">What the loaded records include</h2>
          <Coverage data={data} />
        </section>
      </div>
    </div>
  );
}

function ReductionBasis({ data }: { data: OutcomesSnapshot }) {
  if (!data.coverage.resolutionFieldsLoaded) {
    return (
      <p className="note">
        Reduction basis is not in the loaded records. PHMSA&apos;s export has a Basis for penalty reduction field, and this site
        can store it, but these rows did not include that field.
      </p>
    );
  }
  if (data.reductionBasis.length === 0) {
    return (
      <p className="note">
        No loaded case stores a reduction basis.
        {data.reducedWithoutBasis > 0
          ? ` ${formatNumber(data.reducedWithoutBasis)} reduced or $0 assessed ${data.reducedWithoutBasis === 1 ? "case has" : "cases have"} a blank basis.`
          : ""}
      </p>
    );
  }
  return (
    <>
      <p className="note">
        Reasons stored on cases whose assessed penalty is below the proposed amount, including Assessed $0. A case can store more
        than one reason.
      </p>
      <TableScrollHint />
      <div className="table-scroll">
        <table className="trend-table">
          <caption className="sr-only">Stored reduction reasons</caption>
          <thead>
            <tr>
              <th>Basis</th>
              <th>Cases</th>
            </tr>
          </thead>
          <tbody>
            {data.reductionBasis.map((item) => (
              <tr key={item.label}>
                <td>{item.label}</td>
                <td>{formatNumber(item.cases)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.reducedWithoutBasis > 0 ? (
        <p className="note">
          {formatNumber(data.reducedWithoutBasis)} reduced or $0 assessed{" "}
          {data.reducedWithoutBasis === 1 ? "case does" : "cases do"} not store a reduction basis.
        </p>
      ) : null}
    </>
  );
}

function Coverage({ data }: { data: OutcomesSnapshot }) {
  const notes: string[] = [];
  if (!data.coverage.resolutionFieldsLoaded) {
    notes.push(
      "Withdrawn dates, resolution types, and reduction bases are not in the loaded records. A closed case with a proposed penalty and no assessed amount is still shown as Withdrawn, no penalty, matching the case page.",
    );
  } else if (data.coverage.withdrawnDatesStored === 0) {
    notes.push("No loaded case stores a penalty withdrawn date.");
  } else {
    notes.push(
      `${formatNumber(data.coverage.withdrawnDatesStored)} ${data.coverage.withdrawnDatesStored === 1 ? "case stores" : "cases store"} a penalty withdrawn date.`,
    );
  }
  if (data.coverage.resolutionFieldsLoaded) {
    if (data.coverage.reductionBasisStored === 0) {
      notes.push("No loaded case stores a reduction basis.");
    } else {
      notes.push(
        `${formatNumber(data.coverage.reductionBasisStored)} ${data.coverage.reductionBasisStored === 1 ? "case stores" : "cases store"} a reduction basis.`,
      );
    }
  }
  if (data.coverage.closedDateMissing > 0) {
    notes.push(
      `${formatNumber(data.coverage.closedDateMissing)} closed ${data.coverage.closedDateMissing === 1 ? "case has" : "cases have"} no closed date in the source.`,
    );
  }
  if (data.coverage.openedDateMissing > 0) {
    notes.push(
      `${formatNumber(data.coverage.openedDateMissing)} ${data.coverage.openedDateMissing === 1 ? "case has" : "cases have"} no opened date in the source.`,
    );
  }
  if (data.coverage.positiveAssessedWithoutProposed > 0) {
    notes.push(
      `${formatNumber(data.coverage.positiveAssessedWithoutProposed)} ${data.coverage.positiveAssessedWithoutProposed === 1 ? "case stores" : "cases store"} a positive assessed amount without a proposed penalty above $0.`,
    );
  }
  if (data.coverage.assessedZeroWithoutProposed > 0) {
    notes.push(
      `${formatNumber(data.coverage.assessedZeroWithoutProposed)} ${data.coverage.assessedZeroWithoutProposed === 1 ? "case stores" : "cases store"} Assessed $0 without a proposed penalty above $0.`,
    );
  }
  if (data.coverage.regionMissing > 0) {
    notes.push(
      `${formatNumber(data.coverage.regionMissing)} ${data.coverage.regionMissing === 1 ? "case has" : "cases have"} no region in the source.`,
    );
  } else {
    notes.push("Every loaded enforcement case stores a PHMSA region.");
  }
  notes.push(
    "This page does not estimate a missing assessed amount, a missing withdrawn date, or a missing reduction reason.",
  );
  return (
    <ul className="outcome-notes">
      {notes.map((note) => (
        <li key={note}>{note}</li>
      ))}
    </ul>
  );
}

function CaseTable({
  id,
  title,
  note,
  rows,
  empty,
  showDays = false,
  showWithdrawnDate = false,
}: {
  id: string;
  title: string;
  note: string;
  rows: NamedCase[];
  empty: string;
  showDays?: boolean;
  showWithdrawnDate?: boolean;
}) {
  return (
    <section className="outcome-block" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <p className="note">{note}</p>
      {rows.length === 0 ? (
        <p className="note">{empty}</p>
      ) : (
        <>
        <TableScrollHint />
        <div className="table-scroll">
          <table className="trend-table">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr>
                <th>Case</th>
                <th>Operator</th>
                <th>Region</th>
                <th>Proposed</th>
                <th>Assessed</th>
                {showDays ? <th>Days</th> : null}
                {showWithdrawnDate ? <th>Withdrawn date</th> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.case_or_report_id}>
                  <td>
                    <Link href={`/records/${encodeURIComponent(item.case_or_report_id)}`}>{item.case_or_report_id}</Link>
                    <span className="note"> · {caseNote(item)}</span>
                  </td>
                  <td>{item.operator_name}</td>
                  <td>{item.region ?? "Region not in the source"}</td>
                  <td>{item.proposed_penalty == null ? "—" : formatMoney(item.proposed_penalty)}</td>
                  <td>{assessedCell(item)}</td>
                  {showDays ? <td>{item.days == null ? "—" : formatNumber(item.days)}</td> : null}
                  {showWithdrawnDate ? (
                    <td>
                      {item.withdrawnDate
                        ? formatDate(item.withdrawnDate)
                        : item.withdrawnDateMissing
                          ? "Not in the source"
                          : "—"}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
    </section>
  );
}

function caseNote(item: NamedCase): string {
  return withdrawnDojNote(item) ?? OUTCOME_LABELS[item.outcome];
}

function assessedCell(item: NamedCase): string {
  const dojNote = withdrawnDojNote(item);
  if (dojNote) return dojNote;
  if (item.outcome === "withdrawn" && item.assessed_penalty == null) return "Withdrawn, no penalty";
  if (item.assessed_penalty === 0) return "Assessed $0";
  if (item.assessed_penalty == null) return "Not yet assessed";
  return formatMoney(item.assessed_penalty);
}

function withdrawnDojNote(item: NamedCase): string | null {
  if (item.outcome !== "withdrawn" || !item.dojListed) return null;
  const numbers = item.dojCaseNumbers.join(", ");
  if (item.dojCivilPenalty == null) {
    return `Withdrawn by PHMSA. Named on PHMSA's DOJ cases listing${numbers ? ` (${numbers})` : ""}`;
  }
  return `Withdrawn by PHMSA. PHMSA's DOJ cases listing shows a civil penalty of ${formatMoney(item.dojCivilPenalty)}${numbers ? ` (${numbers})` : ""}`;
}

function formatDays(value: number | null, count: number): string {
  if (value == null || count === 0) return "—";
  return `${formatNumber(value)} days`;
}

function outcomesResolutionHref(kind: ResolutionKind, filter: { yearFrom: number | null; yearTo: number | null }): string {
  const params = new URLSearchParams();
  if (filter.yearFrom != null) params.set("from", String(filter.yearFrom));
  if (filter.yearTo != null) params.set("to", String(filter.yearTo));
  if (kind !== "nopv") params.set("cases", kind);
  const query = params.toString();
  return query ? `/outcomes?${query}#case-resolutions` : "/outcomes#case-resolutions";
}

function TableScrollHint() {
  return <p className="note table-scroll-hint">On a narrow screen, scroll a table sideways to see every column.</p>;
}
