import type { Metadata } from "next";
import { NewsletterForm } from "@/components/newsletter-form";
import { contactEmail, sponsorEmail } from "@/lib/site";

export const metadata: Metadata = {
  title: "Tuesday & Friday digest",
  description: "Twice-weekly PHMSA Watch email: five enforcement and incident filings, one line each.",
  alternates: { canonical: "/newsletter" },
};

export default function NewsletterPage() {
  return (
    <div className="page">
      <div className="wrap" style={{ maxWidth: "720px" }}>
        <p className="kicker">Newsletter</p>
        <h1 className="page-title">The Tuesday & Friday digest</h1>
        <p className="lede">
          Two emails a week, Tuesday and Friday. Five PHMSA picks — enforcement orders and incident filings — each a single line linking back to the record, then a short section of unverified NRC initial notifications. A “Sponsored by” line runs at the bottom when a sponsor week is active.
        </p>
        <ul className="note" style={{ marginTop: "1rem", paddingLeft: "1.1rem" }}>
          <li>No account. Unsubscribe by replying.</li>
          <li>
            Questions: <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
          </li>
          <li>
            Sponsor this newsletter: <a href={`mailto:${sponsorEmail}`}>{sponsorEmail}</a>
          </li>
          <li>Test and disposable addresses are refused.</li>
          <li>The list is stored here and, when configured, added to the Resend audience segment.</li>
        </ul>
        <div className="panel newsletter-page-form" style={{ marginTop: "1.2rem" }}>
          <NewsletterForm />
        </div>
      </div>
    </div>
  );
}
