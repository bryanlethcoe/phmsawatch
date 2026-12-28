"use client";

import Link from "next/link";
import { useDeferredValue, useMemo, useState } from "react";
import { Pager } from "@/components/pager";
import { SiteLink } from "@/components/site-link";
import { scrollCatalogCount } from "@/lib/catalog-scroll";
import {
  FAILURE_REPORT_PAGE_SIZE,
  failureReportResultLabel,
  failureReportStates,
  failureReportSystemTypes,
  failureReportYears,
  filterFailureReports,
  paginateFailureReports,
  type FailureReport,
  type FailureReportMatchFilter,
  type FailureReportSort,
} from "@/lib/failure-reports";
import { formatDate } from "@/lib/format";

export function FailureReportBrowser({ reports }: { reports: readonly FailureReport[] }) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState("");
  const [systemType, setSystemType] = useState("");
  const [fromYear, setFromYear] = useState("");
  const [toYear, setToYear] = useState("");
  const [match, setMatch] = useState<FailureReportMatchFilter>("all");
  const [sort, setSort] = useState<FailureReportSort>("newest");
  const deferredQuery = useDeferredValue(query);
  const states = useMemo(() => failureReportStates(reports), [reports]);
  const systemTypes = useMemo(() => failureReportSystemTypes(reports), [reports]);
  const years = useMemo(() => failureReportYears(reports), [reports]);
  const filtered = useMemo(
    () =>
      filterFailureReports(reports, {
        q: deferredQuery,
        state,
        systemType,
        fromYear: fromYear ? Number(fromYear) : null,
        toYear: toYear ? Number(toYear) : null,
        match,
        sort,
      }),
    [deferredQuery, fromYear, match, reports, sort, state, systemType, toYear],
  );
  const filterKey = [deferredQuery, state, systemType, fromYear, toYear, match, sort].join("\0");
  const [page, setPage] = useState(1);
  const [pageFilterKey, setPageFilterKey] = useState(filterKey);
  if (pageFilterKey !== filterKey) {
    setPageFilterKey(filterKey);
    setPage(1);
  }
  const requestedPage = pageFilterKey === filterKey ? page : 1;
  const visible = paginateFailureReports(filtered, requestedPage);
  const filteredCount = visible.total;
  const total = reports.length;
  const narrowed =
    query.trim() !== "" ||
    state !== "" ||
    systemType !== "" ||
    fromYear !== "" ||
    toYear !== "" ||
    match !== "all" ||
    sort !== "newest";

  function reset() {
    setQuery("");
    setState("");
    setSystemType("");
    setFromYear("");
    setToYear("");
    setMatch("all");
    setSort("newest");
    setPage(1);
  }

  function showPage(next: number) {
    setPage(next);
    scrollCatalogCount("failure-report-count");
  }

  return (
    <div>
      <div className="search-box">
        <label className="field-label" htmlFor="failure-report-q">
          Search
          <input
            id="failure-report-q"
            className="field"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Operator, state, case number, incident number, or cause"
            autoComplete="off"
            aria-controls="failure-report-results"
          />
        </label>
        <div className="advisory-filters">
          <label className="field-label" htmlFor="failure-report-state">
            State
            <select id="failure-report-state" className="select" value={state} onChange={(event) => setState(event.target.value)}>
              <option value="">All states</option>
              {states.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label" htmlFor="failure-report-system">
            System
            <select
              id="failure-report-system"
              className="select"
              value={systemType}
              onChange={(event) => setSystemType(event.target.value)}
            >
              <option value="">All systems</option>
              {systemTypes.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label" htmlFor="failure-report-from">
            From year
            <select
              id="failure-report-from"
              className="select"
              value={fromYear}
              onChange={(event) => setFromYear(event.target.value)}
            >
              <option value="">Any year</option>
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label" htmlFor="failure-report-to">
            Through year
            <select id="failure-report-to" className="select" value={toYear} onChange={(event) => setToYear(event.target.value)}>
              <option value="">Any year</option>
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label" htmlFor="failure-report-match">
            Linked filings
            <select
              id="failure-report-match"
              className="select"
              value={match}
              onChange={(event) => setMatch(event.target.value as FailureReportMatchFilter)}
            >
              <option value="all">All reports</option>
              <option value="enforcement">Linked to an enforcement case</option>
              <option value="incident">Linked to an incident</option>
              <option value="unmatched">No matching filing</option>
            </select>
          </label>
          <label className="field-label" htmlFor="failure-report-sort">
            Sort
            <select
              id="failure-report-sort"
              className="select"
              value={sort}
              onChange={(event) => setSort(parseSort(event.target.value))}
            >
              <option value="newest">Newest failure first</option>
              <option value="oldest">Oldest failure first</option>
              <option value="operator">Operator</option>
            </select>
          </label>
        </div>
        {narrowed ? (
          <p className="advisory-reset">
            <button className="button button-secondary" type="button" onClick={reset}>
              Clear filters
            </button>
          </p>
        ) : null}
      </div>
      <p id="failure-report-count" className="note advisory-count" aria-live="polite">
        {failureReportResultLabel(visible.from, visible.to, filteredCount, total)}
      </p>
      {filteredCount === 0 ? (
        <p className="note">No reports match these filters.</p>
      ) : (
        <ol id="failure-report-results" className="docket">
          {visible.items.map((report) => (
            <li key={report.id}>
              <FailureReportCard report={report} />
            </li>
          ))}
        </ol>
      )}
      {filteredCount > 0 ? (
        <Pager
          page={visible.page}
          pageSize={FAILURE_REPORT_PAGE_SIZE}
          total={filteredCount}
          onPage={showPage}
          label="Failure investigation report pages"
        />
      ) : null}
    </div>
  );
}

function FailureReportCard({ report }: { report: FailureReport }) {
  return (
    <article className="docket-card">
      <div className="docket-kicker">
        <span>
          {report.operator}
          {report.state ? ` · ${report.state}` : ""}
        </span>
        <time dateTime={report.failureDate}>{formatDate(report.failureDate)}</time>
      </div>
      <h2 className="docket-title">{report.title}</h2>
      <p className="docket-meta">
        {report.systemType}
        {report.apparentCause ? ` · ${report.apparentCause}` : ""}
        {` · Posted ${formatDate(report.postedDate)}`}
        {report.pdfSize ? ` · ${report.pdfSize}` : ""}
      </p>
      {report.notes.map((note) => (
        <p key={note} className="note">
          {note}
        </p>
      ))}
      <LinkedFilings report={report} />
      <p className="bulletin-links">
        <SiteLink className="pdf-link" href={report.pdfUrl}>
          PDF
        </SiteLink>
        <SiteLink className="pdf-link" href={report.reportPageUrl}>
          PHMSA report page
        </SiteLink>
      </p>
    </article>
  );
}

function LinkedFilings({ report }: { report: FailureReport }) {
  if (report.enforcementIds.length === 0 && report.incidentIds.length === 0) {
    return <p className="note">No matching PHMSA Watch filing.</p>;
  }
  return (
    <p className="note">
      {report.enforcementIds.map((id, index) => (
        <span key={id}>
          {index > 0 ? " · " : "Enforcement: "}
          <Link href={`/records/${encodeURIComponent(id)}`}>{id}</Link>
        </span>
      ))}
      {report.enforcementIds.length > 0 && report.incidentIds.length > 0 ? " · " : null}
      {report.incidentIds.map((id, index) => (
        <span key={id}>
          {index > 0 ? " · " : "Incident: "}
          <Link href={`/records/${encodeURIComponent(id)}`}>{id}</Link>
        </span>
      ))}
    </p>
  );
}

function parseSort(value: string): FailureReportSort {
  if (value === "oldest" || value === "operator") return value;
  return "newest";
}
