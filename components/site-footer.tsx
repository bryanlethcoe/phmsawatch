import Link from "next/link";
import { SiteLink } from "@/components/site-link";
import {
  contactEmail,
  disclaimer,
  regulatorySafetyMomentsName,
  regulatorySafetyMomentsUrl,
  sponsorEmail,
} from "@/lib/site";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <p>
          <strong>{disclaimer}</strong>
        </p>
        <p>
          <Link href="/outcomes">Enforcement outcomes</Link>
          {" · "}
          <Link href="/doj-cases">DOJ / EPA Cases</Link>
          {" · "}
          <Link href="/timelines">Incident-to-enforcement timelines</Link>
          {" · "}
          <Link href="/foia">FOIA reading room</Link>
          {" · "}
          <Link href="/failure-reports">Failure investigation reports</Link>
          {" · "}
          <Link href="/advisory-bulletins">Advisory bulletins</Link>
          {" · "}
          <Link href="/interpretations">Letters of interpretation</Link>
          {" · "}
          <Link href="/source-data">Source data</Link>
          {" · "}
          <Link href="/corcoran-quotes">Corcoran quotes</Link>
          {" · "}
          <Link href="/newsletter">Tuesday & Friday digest</Link>
          {" · "}
          <Link href="/submit">Submit a filing or correction</Link>
          {" · "}
          <Link href="/sponsor">Sponsor the site</Link>
        </p>
        <p>
          <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
          {" · "}
          <a href={`mailto:${sponsorEmail}`}>{sponsorEmail}</a>
          {" · "}
          <SiteLink href={regulatorySafetyMomentsUrl}>{regulatorySafetyMomentsName} on YouTube</SiteLink>
        </p>
        <p>Enforcement figures come from PHMSA pipeline enforcement records. Incident figures come from operator-submitted accident and incident files. NRC rows are unverified initial notifications from the National Response Center, kept separate from PHMSA filings. Confirm anything material against the official source linked on each record.</p>
      </div>
    </footer>
  );
}
