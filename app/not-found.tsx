import Link from "next/link";

export default function NotFound() {
  return (
    <div className="page">
      <div className="wrap">
        <p className="kicker">404</p>
        <h1 className="page-title">That page is not in the docket.</h1>
        <p className="lede">The record, operator, or citation may be outside the current dataset.</p>
        <p style={{ marginTop: "1rem" }}>
          <Link className="button" href="/">
            Back to filings
          </Link>
        </p>
      </div>
    </div>
  );
}
