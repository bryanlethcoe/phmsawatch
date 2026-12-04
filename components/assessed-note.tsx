import { formatMoney } from "@/lib/format";
import type { AssessedRollup } from "@/lib/penalty-stats";

export function AssessedNote({ assessed }: { assessed: AssessedRollup }) {
  const percent =
    assessed.percent == null ? "" : ` (${assessed.percent < 0 ? "−" : "+"}${Math.abs(Math.round(assessed.percent * 10) / 10).toFixed(1)}%)`;
  return (
    <p className="note">
      Assessed {formatMoney(assessed.assessed)} of {formatMoney(assessed.proposed)} proposed{percent} across {assessed.cases}{" "}
      {assessed.cases === 1 ? "case" : "cases"} with both amounts.
    </p>
  );
}
