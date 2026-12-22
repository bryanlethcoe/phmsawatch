"use client";

import Link from "next/link";
import { useDeferredValue, useMemo, useState } from "react";
import { Pager } from "@/components/pager";
import {
  INTERPRETATION_PAGE_SIZE,
  citedInterpretationCfrLinks,
  filterInterpretations,
  interpretationDecades,
  interpretationHref,
  interpretationResultLabel,
  interpretationStates,
  interpretationYears,
  paginateInterpretations,
  type InterpretationIndexItem,
  type InterpretationSort,
  type InterpretationWithdrawnFilter,
} from "@/lib/interpretations";
import { scrollCatalogCount } from "@/lib/catalog-scroll";
import { formatDate } from "@/lib/format";

export function InterpretationBrowser({ items }: { items: readonly InterpretationIndexItem[] }) {
  const [query, setQuery] = useState("");
  const [cfr, setCfr] = useState("");
  const [decade, setDecade] = useState("");
  const [year, setYear] = useState("");
  const [state, setState] = useState("");
  const [withdrawn, setWithdrawn] = useState<InterpretationWithdrawnFilter>("all");
  const [sort, setSort] = useState<InterpretationSort>("newest");
  const deferredQuery = useDeferredValue(query);
  const deferredCfr = useDeferredValue(cfr);
  const decades = useMemo(() => interpretationDecades(items), [items]);
  const years = useMemo(() => interpretationYears(items), [items]);
  const states = useMemo(() => interpretationStates(items), [items]);
  const filtered = useMemo(
    () =>
      filterInterpretations(items, {
        q: deferredQuery,
        cfr: deferredCfr,
        decade: decade || null,
        year: year ? Number(year) : null,
        state: state || null,
        withdrawn,
        sort,
      }),
    [decade, deferredCfr, deferredQuery, items, sort, state, withdrawn, year],
  );
  const filterKey = [deferredQuery, deferredCfr, decade, year, state, withdrawn, sort].join("\0");
  const [page, setPage] = useState(1);
  const [pageFilterKey, setPageFilterKey] = useState(filterKey);
  if (pageFilterKey !== filterKey) {
    setPageFilterKey(filterKey);
    setPage(1);
  }
  const requestedPage = pageFilterKey === filterKey ? page : 1;
  const visible = paginateInterpretations(filtered, requestedPage);
  const filteredCount = visible.total;
  const total = items.length;
  const narrowed =
    query.trim() !== "" ||
    cfr.trim() !== "" ||
    decade !== "" ||
    year !== "" ||
    state !== "" ||
    withdrawn !== "all" ||
    sort !== "newest";

  function reset() {
    setQuery("");
    setCfr("");
    setDecade("");
    setYear("");
    setState("");
    setWithdrawn("all");
    setSort("newest");
    setPage(1);
  }

  function showPage(next: number) {
    setPage(next);
    scrollCatalogCount("interpretation-count");
  }

  return (
    <div>
      <div className="search-box">
        <label className="field-label" htmlFor="interpretation-q">
          Search
          <input
            id="interpretation-q"
            className="field"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Ref ID, company, summary, or 49 CFR section"
            autoComplete="off"
            aria-controls="interpretation-results"
          />
        </label>
        <div className="interpretation-filters">
          <label className="field-label" htmlFor="interpretation-cfr">
            49 CFR section
            <input
              id="interpretation-cfr"
              className="field"
              type="text"
              value={cfr}
              onChange={(event) => setCfr(event.target.value)}
              placeholder="192.3"
              autoComplete="off"
            />
          </label>
          <label className="field-label" htmlFor="interpretation-decade">
            Decade
            <select
              id="interpretation-decade"
              className="select"
              value={decade}
              onChange={(event) => setDecade(event.target.value)}
            >
              <option value="">Any decade</option>
              {decades.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label" htmlFor="interpretation-year">
            Year
            <select id="interpretation-year" className="select" value={year} onChange={(event) => setYear(event.target.value)}>
              <option value="">Any year</option>
              {years.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label" htmlFor="interpretation-state">
            State
            <select id="interpretation-state" className="select" value={state} onChange={(event) => setState(event.target.value)}>
              <option value="">Any state</option>
              {states.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label" htmlFor="interpretation-withdrawn">
            Status
            <select
              id="interpretation-withdrawn"
              className="select"
              value={withdrawn}
              onChange={(event) =>
                setWithdrawn(
                  event.target.value === "withdrawn" ? "withdrawn" : event.target.value === "current" ? "current" : "all",
                )
              }
            >
              <option value="all">All letters</option>
              <option value="current">Not withdrawn</option>
              <option value="withdrawn">Withdrawn</option>
            </select>
          </label>
          <label className="field-label" htmlFor="interpretation-sort">
            Sort
            <select
              id="interpretation-sort"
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
      <p id="interpretation-count" className="note advisory-count" aria-live="polite">
        {interpretationResultLabel(visible.from, visible.to, filteredCount, total)}
      </p>
      {filteredCount === 0 ? (
        <p className="note">No letters match these filters.</p>
      ) : (
        <ol id="interpretation-results" className="docket">
          {visible.items.map((item) => (
            <li key={item.slug}>
              <InterpretationCard item={item} />
            </li>
          ))}
        </ol>
      )}
      {filteredCount > 0 ? (
        <Pager
          page={visible.page}
          pageSize={INTERPRETATION_PAGE_SIZE}
          total={filteredCount}
          onPage={showPage}
          label="Interpretation pages"
        />
      ) : null}
    </div>
  );
}

function InterpretationCard({ item }: { item: InterpretationIndexItem }) {
  const links = citedInterpretationCfrLinks(item.cfr_sections);
  const title = item.company ?? item.ref_id;

  return (
    <article className="docket-card">
      <div className="docket-kicker">
        <span className="bulletin-badges">
          <Link className="bulletin-badge" href={interpretationHref(item.slug)}>
            {item.ref_id}
          </Link>
          {item.withdrawn ? <span className="bulletin-badge withdrawn">Withdrawn</span> : null}
          {item.supersedes_prior_letter ? <span className="bulletin-badge">Supersedes a prior letter</span> : null}
        </span>
        <time dateTime={item.date}>{formatDate(item.date)}</time>
      </div>
      <h2 className="docket-title">
        <Link href={interpretationHref(item.slug)}>{title}</Link>
      </h2>
      <p className="docket-meta">
        {item.company ? item.company : "Company not listed"}
        {item.state ? ` · ${item.state}` : ""}
      </p>
      <p className="bulletin-summary">{item.summary}</p>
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
        <Link className="pdf-link" href={interpretationHref(item.slug)}>
          Read letter
        </Link>
        <a className="pdf-link" href={item.pdf_url} target="_blank" rel="noopener noreferrer">
          PDF
        </a>
        <a className="pdf-link" href={item.url} target="_blank" rel="noopener noreferrer">
          PHMSA
        </a>
      </p>
    </article>
  );
}
