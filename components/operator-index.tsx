import Link from "next/link";
import { operatorHref } from "@/lib/records";

export interface OperatorRow {
  opid: string;
  operator_name: string;
  enforcement_count: number;
  incident_count: number;
  proposedLabel: string;
  latestLabel: string;
  system_types: string[];
}

export function OperatorIndex({ operators }: { operators: OperatorRow[] }) {
  if (operators.length === 0) {
    return <p className="note">No operators match that search.</p>;
  }

  return (
    <div>
      {operators.map((operator) => (
        <Link key={operator.opid} href={operatorHref(operator.opid)} className="operator-row">
          <div className="operator-name">{operator.operator_name}</div>
          <div className="docket-meta">
            <span className="mono">OpID {operator.opid}</span>
            {" · "}
            {operator.enforcement_count} enforcement
            {" · "}
            {operator.incident_count} incident{operator.incident_count === 1 ? "" : "s"}
            {operator.proposedLabel ? ` · ${operator.proposedLabel} proposed` : ""}
            {operator.latestLabel ? ` · latest ${operator.latestLabel}` : ""}
          </div>
          <div className="docket-meta">{operator.system_types.join(" · ") || "System not listed"}</div>
        </Link>
      ))}
    </div>
  );
}
