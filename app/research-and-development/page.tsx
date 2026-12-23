import type { Metadata } from "next";
import { RosapBrowser } from "@/components/rosap-browser";
import { RosapSearch } from "@/components/rosap-search";
import { SiteLink } from "@/components/site-link";
import { formatNumber } from "@/lib/format";
import { rosapGuide, rosapReports } from "@/lib/rosap-read";

export const metadata: Metadata = {
  title: "Research and development preview",
  description:
    "Preview guide to PHMSA's research and development program, with links to PHMSA's own pages and a search of the PHMSA Collection on ROSA P.",
  alternates: { canonical: "/research-and-development" },
  robots: { index: false, follow: false },
};

export default function ResearchAndDevelopmentPage() {
  const videos = rosapReports.filter((report) => report.item_type === "Video").length;
  const reportsWithPdf = rosapReports.filter((report) => report.has_full_text).length;
  const matched = rosapReports.filter((report) => report.match_status === "matched").length;

  return (
    <div className="page">
      <div className="wrap">
        <p className="kicker">Preview · not in the site navigation</p>
        <h1 className="page-title">PHMSA research and development</h1>
        <p className="lede">
          A guide to PHMSA&apos;s research program, with links to PHMSA&apos;s own pages, and a catalog of the PHMSA Collection on ROSA P.
        </p>
        <p className="note lede-follow">
          This preview links out. It does not copy PHMSA&apos;s R&D pages, and it does not host the ROSA P PDFs or videos.
        </p>
        <nav className="source-jump" aria-label="Sections on this page">
          <a href="#guide">Guide</a>
          {" · "}
          <a href="#reports">Reports and videos</a>
          {" · "}
          <a href="#search">Search</a>
        </nav>

        <section id="guide" className="rosap-section" aria-labelledby="guide-heading">
          <h2 id="guide-heading">About PHMSA&apos;s R&D site</h2>
          {rosapGuide.intro.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          <ul className="rosap-link-list">
            {rosapGuide.phmsa_links.map((link) => (
              <li key={link.url}>
                <SiteLink href={link.url}>{link.label}</SiteLink>
                <p className="note">{link.note}</p>
              </li>
            ))}
          </ul>
          <p>
            The reports and videos themselves are kept by the National Transportation Library in the{" "}
            <SiteLink href={rosapGuide.rosap_collection.url}>{rosapGuide.rosap_collection.label}</SiteLink>.
          </p>
        </section>

        <section id="reports" className="rosap-section" aria-labelledby="reports-heading">
          <h2 id="reports-heading">PHMSA reports and videos on ROSA P</h2>
          <p>
            {formatNumber(rosapReports.length)} records from the PHMSA Collection, including {formatNumber(reportsWithPdf)} reports
            with a PDF and {formatNumber(videos)} thermite test videos. {formatNumber(matched)} records are matched to a pipeline
            R&D project page on PHMSA. Each title opens the item on ROSA P.
          </p>
          <RosapBrowser reports={rosapReports} />
        </section>

        <section id="search" className="rosap-section" aria-labelledby="search-heading">
          <h2 id="search-heading">Search inside the reports</h2>
          <RosapSearch reports={rosapReports} />
        </section>
      </div>
    </div>
  );
}
