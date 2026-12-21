import type { Metadata } from "next";
import { SponsorForm } from "@/components/sponsor-form";
import { getLiveStats } from "@/lib/data";
import { databaseConfigured } from "@/lib/db";
import { formatNumber } from "@/lib/format";
import { sponsorEmail } from "@/lib/site";

export const metadata: Metadata = {
  title: "Sponsor",
  description: "Sponsor PHMSA Watch for $250 a week: the site bar plus a line in the Tuesday & Friday digest.",
  alternates: { canonical: "/sponsor" },
};

export default async function SponsorPage() {
  const configured = databaseConfigured();
  const stats = configured ? await getLiveStats() : null;

  return (
    <div className="page">
      <div className="wrap" style={{ maxWidth: "800px" }}>
        <p className="kicker">Sponsorship</p>
        <h1 className="page-title">Reach pipeline and LNG compliance teams.</h1>
        <p className="lede">
          PHMSA Watch is a narrow public docket: enforcement orders, penalties, cited regulations, and incident filings. The people who read it already work this subject.
        </p>

        <div className="offer" style={{ marginTop: "1.3rem" }}>
          <p className="kicker">Starting offer</p>
          <p>
            <strong>$250/week</strong>
          </p>
          <ul>
            <li>The site sponsor bar for that week, linked through /go/your-name.</li>
            <li>A “Sponsored by” line in that week’s Tuesday and Friday digests.</li>
          </ul>
          <p className="note">
            There is no checkout on this site. Email{" "}
            <a href={`mailto:${sponsorEmail}`}>{sponsorEmail}</a> or send a note and the publisher will reply with the week and the copy.
          </p>
        </div>

        <section aria-labelledby="live-stats" style={{ marginTop: "1.5rem" }}>
          <h2 id="live-stats" className="section-head" style={{ display: "block", fontFamily: "var(--font-newsreader), Georgia, serif", fontSize: "1.4rem" }}>
            Live audience
          </h2>
          {stats ? (
            <dl className="metrics">
              <div>
                <dt>Pageviews</dt>
                <dd>{formatNumber(stats.pageviews)}</dd>
              </div>
              <div>
                <dt>Subscribers</dt>
                <dd>{formatNumber(stats.subscribers)}</dd>
              </div>
              <div>
                <dt>Tracked records</dt>
                <dd>{formatNumber(stats.records)}</dd>
              </div>
              <div>
                <dt>Operators</dt>
                <dd>{formatNumber(stats.operators)}</dd>
              </div>
            </dl>
          ) : (
            <p className="note">
              {configured
                ? "Live Postgres stats are temporarily unavailable."
                : "Live pageview and subscriber counts appear once DATABASE_URL is connected. Record totals on the home page still read from the bundled public dataset."}
            </p>
          )}
        </section>

        <section className="panel" style={{ marginTop: "1.4rem" }} aria-labelledby="contact">
          <h2 id="contact" style={{ fontFamily: "var(--font-newsreader), Georgia, serif", fontSize: "1.45rem", marginTop: 0 }}>
            Get in touch
          </h2>
          <SponsorForm />
        </section>
      </div>
    </div>
  );
}
