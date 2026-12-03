"use client";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  void error.digest;
  return (
    <div className="page">
      <div className="wrap">
        <p className="kicker">Error</p>
        <h1 className="page-title">This page could not be loaded.</h1>
        <p className="lede">The public dataset is still available from the home page if this was a temporary fault.</p>
        <button className="button" type="button" onClick={() => reset()} style={{ marginTop: "1rem" }}>
          Try again
        </button>
      </div>
    </div>
  );
}
