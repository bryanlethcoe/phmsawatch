import Link from "next/link";
import { disclaimer } from "@/lib/site";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <p>
          <strong>{disclaimer}</strong>
        </p>
        <p>
          <Link href="/foia">FOIA reading room</Link>
          {" · "}
          <Link href="/newsletter">Tuesday digest</Link>
          {" · "}
          <Link href="/submit">Submit a filing or correction</Link>
          {" · "}
          <Link href="/sponsor">Sponsor the site</Link>
        </p>
        <p>Enforcement figures come from PHMSA pipeline enforcement records. Incident figures come from operator-submitted accident and incident files. NRC rows are unverified initial notifications from the National Response Center, kept separate from PHMSA filings. Confirm anything material against the official source linked on each record.</p>
      </div>
    </footer>
  );
}
