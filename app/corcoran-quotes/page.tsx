import type { Metadata } from "next";
import { CorcoranQuoteCard } from "@/components/corcoran-quote-card";
import { InlineMarkup } from "@/components/inline-markup";
import {
  CORCORAN_CITED_COUNT,
  CORCORAN_QUOTE_COUNT,
  CORCORAN_QUOTES_PATH,
  CORCORAN_THEME_COUNT,
  CORCORAN_TOP_PICK_COUNT,
  corcoranQuotes,
} from "@/lib/corcoran-quotes";

export const metadata: Metadata = {
  title: "Dr. Bill Corcoran quotes",
  description:
    "Verbatim Firebird Forum Safety Moments quotes from Dr. William R. “Bill” Corcoran, with a separate section of notable quotes he cited from others.",
  alternates: { canonical: CORCORAN_QUOTES_PATH },
};

export default function CorcoranQuotesPage() {
  const { info, scope, tipTitle, tipBody, topPicks, themes, cited } = corcoranQuotes;

  return (
    <div className="page corcoran-quotes-page">
      <div className="wrap">
        <p className="kicker">Firebird Forum · Safety Moments Reference</p>
        <h1 className="page-title">{corcoranQuotes.title}</h1>
        <p className="lede">
          <InlineMarkup text={info} />
        </p>
        <p className="lede lede-follow">
          <InlineMarkup text={scope} />
        </p>

        <dl className="metrics corcoran-metrics">
          <div>
            <dt>Verbatim quotes</dt>
            <dd>{CORCORAN_QUOTE_COUNT}</dd>
            <p className="note">In Dr. Bill Corcoran’s own words</p>
          </div>
          <div>
            <dt>Safety Moments themes</dt>
            <dd>{CORCORAN_THEME_COUNT}</dd>
            <p className="note">Plus Top {CORCORAN_TOP_PICK_COUNT} Openers & Closers</p>
          </div>
          <div>
            <dt>Cited from others</dt>
            <dd>{CORCORAN_CITED_COUNT}</dd>
            <p className="note">Separate attribution-verified section</p>
          </div>
        </dl>

        <aside className="corcoran-callout" aria-labelledby="attribution-check-heading">
          <h2 id="attribution-check-heading">Editorial Note — {tipTitle}</h2>
          <p>
            <InlineMarkup text={tipBody} />
          </p>
        </aside>

        <nav className="source-jump corcoran-contents" aria-label="Contents">
          <p className="kicker">Contents</p>
          <ol>
            <li>
              <a href="#top-15">Top 15 Safety-Moment Openers & Closers</a> ({CORCORAN_TOP_PICK_COUNT})
            </li>
            {themes.map((theme, index) => (
              <li key={theme.id}>
                <a href={`#${theme.id}`}>
                  Theme {String(index + 1).padStart(2, "0")}: {theme.title}
                </a>{" "}
                ({theme.quotes.length})
              </li>
            ))}
            <li>
              <a href={`#${cited.id}`}>Part II: {cited.title}</a> ({cited.quotes.length})
            </li>
          </ol>
        </nav>

        <section id="top-15" className="corcoran-section" aria-labelledby="top-15-heading">
          <h2 id="top-15-heading">Top 15 Safety-Moment Openers & Closers</h2>
          <p className="note">
            Quick Picks — High-impact verbatim lines by Dr. Bill Corcoran ready for Safety Moment openings and closings.
          </p>
          <div className="table-scroll">
            <table className="table-index corcoran-top-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Role</th>
                  <th scope="col">Verbatim quote</th>
                  <th scope="col">Firebird Forum citation</th>
                </tr>
              </thead>
              <tbody>
                {topPicks.map((pick) => (
                  <tr key={pick.num}>
                    <td className="num">{pick.num}</td>
                    <td>
                      <span className={`corcoran-role is-${pick.role.toLowerCase()}`}>{pick.role}</span>
                    </td>
                    <td className="corcoran-top-quote">{pick.quote}</td>
                    <td className="cite">{pick.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="part-i" className="corcoran-section" aria-labelledby="part-i-heading">
          <h2 id="part-i-heading">Part I — {CORCORAN_QUOTE_COUNT} Verbatim Dr. Bill Corcoran Quotes</h2>
          <p className="note">
            All {CORCORAN_QUOTE_COUNT} quotes across the {CORCORAN_THEME_COUNT} themes below are verbatim in Dr. William
            R. (“Bill”) Corcoran’s own words, each paired with its source document and a practical Safety Moment usage
            cue.
          </p>

          {themes.map((theme, index) => (
            <section key={theme.id} id={theme.id} className="corcoran-theme" aria-labelledby={`${theme.id}-heading`}>
              <h3 id={`${theme.id}-heading`}>{theme.title}</h3>
              <p className="corcoran-theme-meta">
                Theme {index + 1} of {CORCORAN_THEME_COUNT} · {theme.quotes.length} verbatim quotes by Dr. Bill Corcoran
              </p>
              {theme.quotes.map((entry) => (
                <CorcoranQuoteCard key={`${theme.id}-${entry.quote}`} entry={entry} />
              ))}
            </section>
          ))}
        </section>

        <section id={cited.id} className="corcoran-section corcoran-cited" aria-labelledby="part-ii-heading">
          <h2 id="part-ii-heading">
            Part II — {cited.title} ({cited.quotes.length})
          </h2>
          <aside className="corcoran-callout is-cited" aria-labelledby="cited-notice-heading">
            <h3 id="cited-notice-heading">Attribution Notice — Do Not Attribute to Dr. Bill Corcoran</h3>
            <p>
              <InlineMarkup text={cited.intro} />
            </p>
          </aside>
          {cited.quotes.map((entry) => (
            <CorcoranQuoteCard key={`cited-${entry.quote}`} entry={entry} variant="cited" />
          ))}
        </section>
      </div>
    </div>
  );
}
