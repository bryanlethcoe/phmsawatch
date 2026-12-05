import type { ReactNode } from "react";
import { formatCompactMoney, formatMoney, formatNumber } from "@/lib/format";

export const PROPERTY_DAMAGE_NOTE =
  "PHMSA's total estimated cost from incident and accident reports, including property damage, gas released, emergency response, environmental, and other costs. Amounts may be revised, and not every incident reports a cost.";

/** Shown only when the view includes incident filings. The count is incidents that reported a cost. */
export function IncidentDamageLine({
  amount,
  incidents,
  incidentFilings,
}: {
  amount: number;
  incidents: number;
  incidentFilings: number;
}) {
  if (incidentFilings <= 0) return null;
  const noun = incidents === 1 ? "incident" : "incidents";
  return (
    <section className="figure-block" aria-label="Incidents">
      <p className="kicker">Incidents</p>
      <p className="damage-line">
        Reported total cost:{" "}
        <span className="damage-amount" title={formatMoney(amount)}>
          {formatCompactMoney(amount)}
        </span>{" "}
        across {formatNumber(incidents)} {noun}
      </p>
      <p className="note">{PROPERTY_DAMAGE_NOTE}</p>
    </section>
  );
}

export function EnforcementBlock({ children }: { children: ReactNode }) {
  return (
    <section className="figure-block" aria-label="Enforcement">
      <p className="kicker">Enforcement</p>
      {children}
    </section>
  );
}
