import type { Metadata } from "next";
import { InterpretationBrowser } from "@/components/interpretation-browser";
import { InterpretationDisclaimer } from "@/components/interpretation-disclaimer";
import { SiteLink } from "@/components/site-link";
import { interpretationIndex } from "@/lib/interpretation-index";
import { citedInterpretationCfrLinks, INTERPRETATION_INDEX_URL, PENDING_INTERPRETATIONS_URL } from "@/lib/interpretations";
import { pendingInterpretationReview } from "@/lib/pending-interpretations";
import { formatDate, formatNumber } from "@/lib/format";
import Link from "next/link";

const earliest = interpretationIndex[interpretationIndex.length - 1]?.date;
const latest = interpretationIndex[0]?.date;
const pending = pendingInterpretationReview;

export const metadata: Metadata = {
  title: "Letters of interpretation",
  description: `PHMSA Office of Pipeline Safety letters of interpretation${
    earliest && latest ? `, ${formatDate(earliest)} through ${formatDate(latest)}` : ""
  }.`,
  alternates: { canonical: "/interpretations" },
};

export default function InterpretationsPage() {
  return (
    <div className="page">
      <div className="wrap">
        <p className="kicker">Office of Pipeline Safety</p>
        <h1 className="page-title">Letters of interpretation</h1>
        <p className="lede">
          PHMSA’s Office of Pipeline Safety issues written interpretations of the pipeline safety regulations. This catalog lists{" "}
          {formatNumber(interpretationIndex.length)} historical pipeline letters
          {earliest && latest ? `, ${formatDate(earliest)} through ${formatDate(latest)}` : ""}. Requestor names and contact
          details are redacted on this site.
        </p>
        <InterpretationDisclaimer />
        <p className="note lede-follow">
          Each letter links to the official PHMSA page and PDF. Those PHMSA originals are unredacted. Two distinct 1973 letters
          share Ref ID PI-73-012; each has its own page.
        </p>
        <PendingInterpretations />
        <InterpretationBrowser items={interpretationIndex} />
        <p className="source-line">
          Source:{" "}
          <SiteLink href={INTERPRETATION_INDEX_URL}>
            PHMSA Letters of Interpretation
          </SiteLink>
        </p>
      </div>
    </div>
  );
}

function PendingInterpretations() {
  const open = pending.open_for_public_comment;
  const closed = pending.comment_period_closed;

  return (
    <section className="pending-interpretations" aria-labelledby="pending-interpretations">
      <div className="section-head">
        <h2 id="pending-interpretations">Pending interpretations under review</h2>
        <span className="count">
          {formatNumber(open.length)} open · {formatNumber(closed.length)} awaiting issuance
        </span>
      </div>
      <p className="note">
        PHMSA posts incoming pipeline interpretation requests for a 30-day public comment period, then issues a written
        response. Status below is from PHMSA’s OPS Interpretation Review page, last updated {pending.source_page_last_updated}.
        Checked {formatDate(pending.checked_as_of)}.{" "}
        <SiteLink href={PENDING_INTERPRETATIONS_URL}>
          OPS Interpretation Review
        </SiteLink>
      </p>
      {open.length === 0 ? (
        <p className="note">No interpretation requests are currently open for public comment.</p>
      ) : (
        <PendingTable items={open} status="Open for public comment" />
      )}
      {closed.length > 0 ? (
        <>
          <h3 className="pending-subhead">Comment period closed, awaiting final PHMSA response</h3>
          <p className="note">
            Each pending Ref ID opens PHMSA’s request page. That page is the requester’s letter.
          </p>
          <PendingTable items={closed} status="Comment period closed / awaiting final PHMSA response" />
        </>
      ) : null}
    </section>
  );
}

function PendingTable({
  items,
  status,
}: {
  items: typeof pending.comment_period_closed;
  status: string;
}) {
  return (
    <div className="table-scroll">
      <table className="materials interpretation-table">
        <thead>
          <tr>
            <th>Ref ID</th>
            <th>Company</th>
            <th>49 CFR</th>
            <th>Posted</th>
            <th>Comments closed</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const links = citedInterpretationCfrLinks(item.cfr_sections);
            return (
              <tr key={item.ref_id}>
                <td>
                  <SiteLink href={item.request_url}>
                    {item.ref_id}
                  </SiteLink>
                </td>
                <td>{item.company}</td>
                <td>
                  {links.length > 0
                    ? links.map((link, index) => (
                        <span key={link.section}>
                          {index > 0 ? ", " : null}
                          <Link href={link.href}>{link.label}</Link>
                        </span>
                      ))
                    : item.code_section}
                </td>
                <td>
                  <time dateTime={item.date_posted}>{formatDate(item.date_posted)}</time>
                </td>
                <td>
                  <time dateTime={item.comments_closed}>{formatDate(item.comments_closed)}</time>
                </td>
                <td>{status}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
