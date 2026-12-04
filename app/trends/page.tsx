import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { getTrends } from "@/lib/trends-data";

const TrendsCharts = dynamic(() => import("@/components/trends-charts").then((mod) => mod.TrendsCharts), {
  loading: () => <p className="note">Loading charts.</p>,
});

export const metadata: Metadata = {
  title: "Trends",
  description: "PHMSA civil penalties, enforcement cases, cited regulations, and incident filings over time.",
  alternates: { canonical: "/trends" },
};

export default async function TrendsPage() {
  const trends = await getTrends();
  return (
    <div className="page">
      <div className="wrap">
        <p className="kicker">PHMSA enforcement and incident filings</p>
        <h1 className="page-title">Trends</h1>
        <p className="lede">
          Proposed and assessed civil penalties, the kinds of cases PHMSA opens, the regulations it cites, and operator incident filings.
        </p>
        <p className="note">Data as of {trends.dataAsOf ?? "the latest PHMSA export"}.</p>
        <p className="source-line">
          Source: PHMSA pipeline enforcement records and operator accident and incident filings. Department of Justice settlements are not included.
        </p>
        <TrendsCharts data={trends} />
      </div>
    </div>
  );
}
