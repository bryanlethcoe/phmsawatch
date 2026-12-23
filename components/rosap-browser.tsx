"use client";

import { useMemo, useState } from "react";
import { Pager } from "@/components/pager";
import { SiteLink } from "@/components/site-link";
import { scrollCatalogCount } from "@/lib/catalog-scroll";
import {
  ROSAP_PAGE_SIZE,
  filterRosapReports,
  paginateRosapReports,
  programLabel,
  reportCredit,
  rosapItemTypes,
  rosapPrograms,
  rosapResultLabel,
  rosapYears,
  type RosapMatchFilter,
  type RosapReport,
  type RosapSort,
} from "@/lib/rosap";

export function RosapBrowser({ reports }: { reports: readonly RosapReport[] }) {
  const [program, setProgram] = useState("");
  const [itemType, setItemType] = useState("");
  const [fromYear, setFromYear] = useState("");
  const [toYear, setToYear] = useState("");
  const [match, setMatch] = useState<RosapMatchFilter>("all");
  const [sort, setSort] = useState<RosapSort>("newest");
  const programs = useMemo(() => rosapPrograms(reports), [reports]);
  const itemTypes = useMemo(() => rosapItemTypes(reports), [reports]);
  const years = useMemo(() => rosapYears(reports), [reports]);
  const filtered = useMemo(
    () =>
      filterRosapReports(reports, {
        program,
        itemType,
        fromYear: fromYear ? Number(fromYear) : null,
        toYear: toYear ? Number(toYear) : null,
        match,
        sort,
      }),
    [fromYear, itemType, match, program, reports, sort, toYear],
  );
  const filterKey = [program, itemType, fromYear, toYear, match, sort].join("\0");
  const [page, setPage] = useState(1);
  const [pageFilterKey, setPageFilterKey] = useState(filterKey);
  if (pageFilterKey !== filterKey) {
    setPageFilterKey(filterKey);
    setPage(1);
  }
  const requestedPage = pageFilterKey === filterKey ? page : 1;
  const visible = paginateRosapReports(filtered, requestedPage);
  const narrowed =
    program !== "" || itemType !== "" || fromYear !== "" || toYear !== "" || match !== "all" || sort !== "newest";

  function reset() {
    setProgram("");
    setItemType("");
    setFromYear("");
    setToYear("");
    setMatch("all");
    setSort("newest");
    setPage(1);
  }

  function showPage(next: number) {
    setPage(next);
    scrollCatalogCount("rosap-count");
  }

  return (
    <div>
      <div className="search-box">
        <div className="advisory-filters rosap-filters">
          <label className="field-label" htmlFor="rosap-program">
            Program
            <select id="rosap-program" className="select" value={program} onChange={(event) => setProgram(event.target.value)}>
              <option value="">All programs</option>
              {programs.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label" htmlFor="rosap-type">
            Item type
            <select id="rosap-type" className="select" value={itemType} onChange={(event) => setItemType(event.target.value)}>
              <option value="">All types</option>
              {itemTypes.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label" htmlFor="rosap-from">
            From year
            <select id="rosap-from" className="select" value={fromYear} onChange={(event) => setFromYear(event.target.value)}>
              <option value="">Any year</option>
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label" htmlFor="rosap-to">
            Through year
            <select id="rosap-to" className="select" value={toYear} onChange={(event) => setToYear(event.target.value)}>
              <option value="">Any year</option>
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label" htmlFor="rosap-match">
            Project match
            <select
              id="rosap-match"
              className="select"
              value={match}
              onChange={(event) => setMatch(event.target.value === "matched" || event.target.value === "unmatched" ? event.target.value : "all")}
            >
              <option value="all">All records</option>
              <option value="matched">Matched to a pipeline project</option>
              <option value="unmatched">No pipeline project match</option>
            </select>
          </label>
          <label className="field-label" htmlFor="rosap-sort">
            Sort
            <select
              id="rosap-sort"
              className="select"
              value={sort}
              onChange={(event) => {
                const value = event.target.value;
                setSort(value === "oldest" || value === "title" ? value : "newest");
              }}
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="title">Title</option>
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
      <p id="rosap-count" className="note advisory-count" aria-live="polite">
        {rosapResultLabel(visible.from, visible.to, visible.total, reports.length)}
      </p>
      {visible.total === 0 ? (
        <p className="note">No ROSA P records match these filters.</p>
      ) : (
        <ol id="rosap-results" className="docket">
          {visible.items.map((report) => (
            <li key={report.rosap_id}>
              <RosapReportCard report={report} />
            </li>
          ))}
        </ol>
      )}
      {visible.total > 0 ? (
        <Pager page={visible.page} pageSize={ROSAP_PAGE_SIZE} total={visible.total} onPage={showPage} label="ROSA P record pages" />
      ) : null}
    </div>
  );
}

function RosapReportCard({ report }: { report: RosapReport }) {
  const video = report.item_type === "Video";
  return (
    <article className="docket-card">
      <div className="docket-kicker">
        <span className="bulletin-badges">
          <span className="bulletin-badge">{video ? "Video" : report.item_type}</span>
          <span className="bulletin-badge">{programLabel(report.program)}</span>
        </span>
        <span>{report.year ?? "Year unknown"}</span>
      </div>
      <h3 className="rosap-title">
        <SiteLink href={report.rosap_url}>{report.title}</SiteLink>
      </h3>
      <p className="docket-meta">{reportCredit(report)}</p>
      {video ? (
        <p className="note">
          Video on ROSA P. This item has no PDF.{" "}
          <SiteLink href={report.rosap_url}>Open the ROSA P record</SiteLink>
        </p>
      ) : (
        <p className="note">
          Read the report on ROSA P. PHMSA Watch does not host the file.{" "}
          <SiteLink href={report.rosap_url}>ROSA P record</SiteLink>
        </p>
      )}
      {report.pipeline_project ? (
        <p className="note">
          Matched pipeline R&D project:{" "}
          <SiteLink href={report.pipeline_project.phmsa_project_url}>{report.pipeline_project.title}</SiteLink>
        </p>
      ) : null}
      {report.related_pipeline_projects.length > 0 ? (
        <p className="note">
          Related projects on the same contract:{" "}
          {report.related_pipeline_projects.map((project, index) => (
            <span key={project.prj_pk}>
              {index > 0 ? "; " : ""}
              <SiteLink href={project.phmsa_project_url}>{project.title}</SiteLink>
            </span>
          ))}
        </p>
      ) : null}
    </article>
  );
}
