"use client";

import { useState, type FormEvent } from "react";
import { SiteLink } from "@/components/site-link";
import { programLabel, rosapPrograms, rosapYears, type RosapReport } from "@/lib/rosap";

type SnippetPart = { text: string; mark: boolean };
type SearchHit = {
  rosap_id: string;
  title: string;
  rosap_url: string;
  item_type: string;
  year: number | null;
  program: string;
  matchingPages: number;
  metadataMatch: boolean;
  snippets: Array<{ page: number | null; source: "pdf" | "metadata"; parts: SnippetPart[] }>;
  pipeline_project: { title: string; phmsa_project_url: string } | null;
};

export function RosapSearch({ reports }: { reports: readonly RosapReport[] }) {
  const programs = rosapPrograms(reports);
  const years = rosapYears(reports);
  const [query, setQuery] = useState("");
  const [program, setProgram] = useState("");
  const [fromYear, setFromYear] = useState("");
  const [toYear, setToYear] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searched, setSearched] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextQuery = query.trim();
    if (!nextQuery) {
      setHits([]);
      setSearched("");
      setStatus("idle");
      return;
    }
    setStatus("loading");
    const params = new URLSearchParams({ q: nextQuery });
    if (program) params.set("program", program);
    if (fromYear) params.set("from", fromYear);
    if (toYear) params.set("to", toYear);
    try {
      const response = await fetch(`/api/research-search?${params.toString()}`);
      if (!response.ok) throw new Error("search failed");
      const payload = (await response.json()) as { hits: SearchHit[] };
      setHits(payload.hits);
      setSearched(nextQuery);
      setStatus("done");
    } catch {
      setStatus("error");
    }
  }

  return (
    <div>
      <form className="search-box" onSubmit={onSubmit}>
        <label className="field-label" htmlFor="rosap-search-q">
          Search report text
          <input
            id="rosap-search-q"
            className="field"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder='Words are combined; "quoted phrases" work'
            autoComplete="off"
          />
        </label>
        <div className="advisory-filters">
          <label className="field-label" htmlFor="rosap-search-program">
            Program
            <select id="rosap-search-program" className="select" value={program} onChange={(event) => setProgram(event.target.value)}>
              <option value="">All programs</option>
              {programs.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label" htmlFor="rosap-search-from">
            From year
            <select id="rosap-search-from" className="select" value={fromYear} onChange={(event) => setFromYear(event.target.value)}>
              <option value="">Any year</option>
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label" htmlFor="rosap-search-to">
            Through year
            <select id="rosap-search-to" className="select" value={toYear} onChange={(event) => setToYear(event.target.value)}>
              <option value="">Any year</option>
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="advisory-reset">
          <button className="button" type="submit">
            Search
          </button>
        </p>
        <p className="note">
          Search covers the full text of the 124 ROSA P reports, page by page, plus titles, abstracts, and keywords so the 26 videos can still be found. Snippets are short excerpts. Open the ROSA P record to read the report or watch the video.
        </p>
      </form>
      <div id="rosap-search-results" aria-live="polite">
        {status === "loading" ? <p className="note">Searching the ROSA P reports…</p> : null}
        {status === "error" ? <p className="note">The search could not be completed. Try again.</p> : null}
        {status === "done" ? (
          <>
            <p className="note advisory-count">
              {hits.length === 0
                ? `No reports match “${searched}”.`
                : `${hits.length} ${hits.length === 1 ? "record matches" : "records match"} “${searched}”.`}
            </p>
            <ol className="docket">
              {hits.map((hit) => (
                <li key={hit.rosap_id}>
                  <article className="docket-card">
                    <div className="docket-kicker">
                      <span className="bulletin-badges">
                        <span className="bulletin-badge">{hit.item_type === "Video" ? "Video" : hit.item_type}</span>
                        <span className="bulletin-badge">{programLabel(hit.program)}</span>
                      </span>
                      <span>{hit.year ?? "Year unknown"}</span>
                    </div>
                    <h3 className="rosap-title">
                      <SiteLink href={hit.rosap_url}>{hit.title}</SiteLink>
                    </h3>
                    <p className="docket-meta">
                      {hit.matchingPages > 0
                        ? `${hit.matchingPages} matching ${hit.matchingPages === 1 ? "page" : "pages"}`
                        : "Matched in the ROSA P record"}
                      {hit.metadataMatch && hit.matchingPages > 0 ? " · also in the ROSA P title, abstract, or keywords" : ""}
                    </p>
                    {hit.snippets.map((snippet, index) => (
                      <p key={`${hit.rosap_id}-${snippet.page ?? "meta"}-${index}`} className="rosap-snippet">
                        <span className="rosap-snippet-page">
                          {snippet.source === "metadata" ? "ROSA P record" : `Page ${snippet.page}`}
                        </span>
                        {snippet.parts.map((part, partIndex) =>
                          part.mark ? <mark key={partIndex}>{part.text}</mark> : <span key={partIndex}>{part.text}</span>,
                        )}
                      </p>
                    ))}
                    <p className="note">
                      <SiteLink href={hit.rosap_url}>Read on ROSA P</SiteLink>
                      {hit.pipeline_project ? (
                        <>
                          {" · "}
                          <SiteLink href={hit.pipeline_project.phmsa_project_url}>{hit.pipeline_project.title}</SiteLink>
                        </>
                      ) : null}
                    </p>
                  </article>
                </li>
              ))}
            </ol>
          </>
        ) : null}
      </div>
    </div>
  );
}
