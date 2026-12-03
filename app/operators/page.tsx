import type { Metadata } from "next";
import { OperatorIndex } from "@/components/operator-index";
import { getDataset } from "@/lib/data";
import { formatCompactMoney, formatDate } from "@/lib/format";
import { buildOperators } from "@/lib/records";

export const metadata: Metadata = {
  title: "Operators",
  description: "Pipeline operators tracked by PHMSA Watch, sorted by enforcement and incident activity.",
  alternates: { canonical: "/operators" },
};

export default async function OperatorsPage() {
  const dataset = await getDataset();
  const operators = buildOperators(dataset.records).map((operator) => ({
    ...operator,
    proposedLabel: operator.proposed_penalty > 0 ? formatCompactMoney(operator.proposed_penalty) : "",
    latestLabel: operator.latest_date ? formatDate(operator.latest_date) : "",
  }));

  return (
    <div className="page">
      <div className="wrap">
        <p className="kicker">Operator index</p>
        <h1 className="page-title">Operators</h1>
        <p className="lede">
          Each page gathers that operator’s enforcement history — cases, penalties, and cited 49 CFR sections — next to its incident and accident filings.
        </p>
        <div style={{ marginTop: "1.1rem" }}>
          <OperatorIndex operators={operators} />
        </div>
      </div>
    </div>
  );
}
