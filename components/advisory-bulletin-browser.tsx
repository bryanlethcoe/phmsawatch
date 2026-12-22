"use client";

import Link from "next/link";
import { useDeferredValue, useMemo, useState } from "react";
import { Pager } from "@/components/pager";
import {
  ADVISORY_PAGE_SIZE,
  advisoryBulletinParts,
  advisoryBulletinYears,
  advisoryResultLabel,
  bulletinAnchor,
  citedCfrLinks,
  filterAdvisoryBulletins,
  paginateAdvisoryBulletins,
  type AdvisoryBulletin,
  type AdvisoryBulletinSort,
} from "@/lib/advisory-bulletins";
import { scrollCatalogCount } from "@/lib/catalog-scroll";
import { formatDate } from "@/lib/format";

export function AdvisoryBulletinBrowser({ bulletins }: { bulletins: readonly AdvisoryBulletin[] }) {
  const [query, setQuery] = useState("");
  const [part, setPart] = useState("");
  const [fromYear, setFromYear] = useState("");
  const [toYear, setToYear] = useState("");
  const [sort, setSort] = useState<AdvisoryBulletinSort>("newest");
  const deferredQuery = useDeferredValue(query);
  const parts = useMemo(() => advisoryBulletinParts(bulletins), [bulletins]);
  const years = useMemo(() => advisoryBulletinYears(bulletins), [bulletins]);
  const filtered = useMemo(
    () =>
      filterAdvisoryBulletins(bulletins, {
        q: deferredQuery,
        part: part ? Number(part) : null,
        fromYear: fromYear ? Number(fromYear) : null,
        toYear: toYear ? Number(toYear) : null,
        sort,
      }),
    [bulletins, deferredQuery, fromYear, part, sort, toYear],
  );
  const filterKey = [deferredQuery, part, fromYear, toYear, sort].join("\0");
  const [page, setPage] = useState(1);
  const [pageFilterKey, setPageFilterKey] = useState(filterKey);
  if (pageFilterKey !== filterKey) {
    setPageFilterKey(filterKey);
    setPage(1);
  }
  const requestedPage = pageFilterKey === filterKey ? page : 1;
  const visible = paginateAdvisoryBulletins(filtered, requestedPage);
  const filteredCount = visible.total;
  const total = bulletins.length;
  const narrowed = query.trim() !== "" || part !== "" || fromYear !== "" || toYear !== "" || sort !== "newest";

  function reset() {
    setQuery("");
    setPart("");
    setFromYear("");
    setToYear("");
    setSort("newest");
    setPage(1);
  }

  function showPage(next: number) {
    setPage(next);
    scrollCatalogCount("advisory-count");
  }

  return (
    <div>
      <div className="search-box">
        <label className="field-label" htmlFor="advisory-q">
          Search
          <input
            id="advisory-q"
            className="field"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="ADB number, title, citation, docket, or 49 CFR section"
            autoComplete="off"
            aria-controls="advisory-results"
          />
        </label>
        <div className="advisory-filters">
          <label className="field-label" htmlFor="advisory-part">
            49 CFR part
            <select id="advisory-part" className="select" value={part} onChange={(event) => setPart(event.target.value)}>
              <option value="">All parts</option>
              {parts.map((item) => (
                <option key={item} value={item}>
                  Part {item}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label" htmlFor="advisory-from">
            From year
            <select id="advisory-from" className="select" value={fromYear} onChange={(event) => setFromYear(event.target.value)}>
              <option value="">Any year</option>
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label" htmlFor="advisory-to">
            Through year
            <select id="advisory-to" className="select" value={toYear} onChange={(event) => setToYear(event.target.value)}>
              <option value="">Any year</option>
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label" htmlFor="advisory-sort">
            Sort
            <select
              id="advisory-sort"
              className="select"
              value={sort}
              onChange={(event) => setSort(event.target.value === "oldest" ? "oldest" : "newest")}
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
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
      <p id="advisory-count" className="note advisory-count" aria-live="polite">
        {advisoryResultLabel(visible.from, visible.to, filteredCount, total)}
      </p>
      {filteredCount === 0 ? (
        <p className="note">No bulletins match these filters.</p>
      ) : (
        <ol id="advisory-results" className="docket">
          {visible.items.map((bulletin) => (
            <li key={bulletin.documentNumber}>
              <AdvisoryBulletinCard bulletin={bulletin} />
            </li>
          ))}
        </ol>
      )}
      {filteredCount > 0 ? (
        <Pager page={visible.page} pageSize={ADVISORY_PAGE_SIZE} total={filteredCount} onPage={showPage} label="Bulletin pages" />
      ) : null}
    </div>
  );
}

function AdvisoryBulletinCard({ bulletin }: { bulletin: AdvisoryBulletin }) {
  const links = citedCfrLinks(bulletin);
  const statusLabel = bulletin.status
    ? `${bulletin.status.kind === "rescinded" ? "Rescinded" : "Corrected"} ${formatDate(bulletin.status.date)}`
    : null;
  const noticeWord = bulletin.status?.kind === "rescinded" ? "Rescission" : "Correction";

  return (
    <article id={bulletinAnchor(bulletin.documentNumber)} className="docket-card">
      <div className="docket-kicker">
        <span className="bulletin-badges">
          <span className="bulletin-badge">{bulletin.adbNumber}</span>
          {bulletin.status && statusLabel ? (
            <a className={`bulletin-badge ${bulletin.status.kind}`} href={bulletin.status.federalRegisterUrl} target="_blank" rel="noopener noreferrer">
              {statusLabel}
            </a>
          ) : null}
        </span>
        <time dateTime={bulletin.date}>{formatDate(bulletin.date)}</time>
      </div>
      <h2 className="docket-title">{bulletin.title}</h2>
      <p className="docket-meta">
        <span className="mono">{bulletin.frCitation}</span>
        {" · FR Doc. "}
        {bulletin.documentNumber}
        {bulletin.docketNumbers.length > 0 ? ` · ${bulletin.docketNumbers.join(", ")}` : ""}
      </p>
      <p className="bulletin-summary">{bulletin.summary}</p>
      {links.length > 0 ? (
        <div>
          <p className="kicker bulletin-cfr-label">Cited 49 CFR</p>
          <ul className="chips">
            {links.map((link) => (
              <li key={link.section}>
                <Link href={link.href}>{link.label}</Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="bulletin-links">
        <a className="pdf-link" href={bulletin.pdfUrl} target="_blank" rel="noopener noreferrer">
          PDF
        </a>
        <a className="pdf-link" href={bulletin.federalRegisterUrl} target="_blank" rel="noopener noreferrer">
          Federal Register
        </a>
        {bulletin.phmsaUrl ? (
          <a className="pdf-link" href={bulletin.phmsaUrl} target="_blank" rel="noopener noreferrer">
            PHMSA
          </a>
        ) : null}
      </p>
      {bulletin.status ? (
        <p className="note bulletin-note">
          {bulletin.status.note}{" "}
          <a href={bulletin.status.pdfUrl} target="_blank" rel="noopener noreferrer">
            {noticeWord} PDF
          </a>
          {" · "}
          <a href={bulletin.status.federalRegisterUrl} target="_blank" rel="noopener noreferrer">
            {noticeWord} in the Federal Register
          </a>
          {" · "}
          <span className="mono">{bulletin.status.frCitation}</span>
        </p>
      ) : null}
      {bulletin.relation ? (
        <p className="note bulletin-note">
          {bulletin.relation.kind === "updated_by" ? "Updated by" : "Updates"}{" "}
          <a href={`#${bulletinAnchor(bulletin.relation.documentNumber)}`}>{bulletin.relation.adbNumber}</a>
          {` (${formatDate(bulletin.relation.date)}).`}
        </p>
      ) : null}
      {bulletin.sameNumberAs ? (
        <p className="note bulletin-note">
          {"Also printed as "}
          {bulletin.adbNumber}
          {" on "}
          <a href={`#${bulletinAnchor(bulletin.sameNumberAs.documentNumber)}`}>{formatDate(bulletin.sameNumberAs.date)}</a>
          {` (FR Doc. ${bulletin.sameNumberAs.documentNumber}).`}
        </p>
      ) : null}
    </article>
  );
}
