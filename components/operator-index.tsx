"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { operatorHref } from "@/lib/records";
import type { OperatorSummary } from "@/lib/types";

export interface OperatorRow extends OperatorSummary {
  proposedLabel: string;
  latestLabel: string;
}

export function OperatorIndex({ operators }: { operators: OperatorRow[] }) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return operators;
    return operators.filter((operator) => {
      const haystack = [operator.operator_name, operator.opid, ...operator.system_types, ...operator.states, ...operator.regions]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [operators, query]);

  return (
    <div>
      <label className="field-label" htmlFor="operator-search">
        Find an operator
        <input
          id="operator-search"
          className="field"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Name, OpID, state, or system"
        />
      </label>
      <p className="count" style={{ marginTop: "0.75rem" }}>
        {filtered.length} of {operators.length} operators, sorted by filing activity
      </p>
      {filtered.length === 0 ? <p className="note">No operators match that search.</p> : null}
      <div>
        {filtered.map((operator) => (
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
    </div>
  );
}
