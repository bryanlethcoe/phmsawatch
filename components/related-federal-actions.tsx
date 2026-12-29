import Link from "next/link";
import { SiteLink } from "@/components/site-link";
import { formatDate } from "@/lib/format";
import {
  relatedFederalActionPenaltyLine,
  relatedFederalActionStatusLine,
  type FederalSettlement,
  type IncidentRelatedFederalAction,
} from "@/lib/incident-related-federal-actions";

export function RelatedFederalActions({
  actions,
}: {
  actions: Array<IncidentRelatedFederalAction | FederalSettlement>;
}) {
  if (actions.length === 0) return null;
  const heading = actions.length === 1 ? "Related federal action" : "Related federal actions";
  return (
    <section className="documents" aria-labelledby="related-federal-actions">
      <h2 id="related-federal-actions">{heading}</h2>
      <p className="note">
        Separate EPA/DOJ action, not PHMSA enforcement. Non-PHMSA source. These figures are not PHMSA civil penalties
        and are not included in PHMSA penalty totals or incident cost totals.
      </p>
      <ul className="doc-list">
        {actions.map((action) => (
          <li key={actionKey(action)}>
            <SiteLink href={action.source_url}>
              {action.source_label} · {formatDate(action.source_date)} · {action.title} ↗
            </SiteLink>
            <p className="note">
              {action.label} · {relatedFederalActionPenaltyLine(action)}
            </p>
            {action.proposed ? (
              <p className="note">Proposed settlement · {formatDate(action.source_date)}</p>
            ) : null}
            {courtLine(action) ? <p className="note">{courtLine(action)}</p> : null}
            {relatedFederalActionStatusLine(action) && !action.entered_date && !action.lodged_date ? (
              <p className="note">{relatedFederalActionStatusLine(action)}</p>
            ) : null}
            {action.entered_date && action.entry_source_url ? (
              <p className="note">
                Entry confirmed from{" "}
                <SiteLink href={action.entry_source_url}>{action.entry_source_label ?? "court docket"} ↗</SiteLink>
                {action.entered_decree_url ? (
                  <>
                    {" · "}
                    <SiteLink href={action.entered_decree_url}>Entered consent decree ↗</SiteLink>
                  </>
                ) : null}
              </p>
            ) : null}
            {action.decree_terms ? <p className="note">{action.decree_terms}</p> : null}
            {"multi_incident_note" in action && action.multi_incident_note ? (
              <p className="note">{action.multi_incident_note}</p>
            ) : null}
            <p className="note">{action.note}</p>
            <FederalActionLinks action={action} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function actionKey(action: IncidentRelatedFederalAction | FederalSettlement): string {
  if ("settlement_id" in action) return `${action.settlement_id}-${action.incident_id || "case"}`;
  return action.id;
}

function courtLine(action: IncidentRelatedFederalAction | FederalSettlement): string | null {
  if (!action.court && !action.docket && !action.entered_date && !action.lodged_date) return null;
  return [
    action.court,
    action.docket,
    action.entered_date
      ? `Consent decree entered ${formatDate(action.entered_date)}`
      : action.lodged_date
        ? `Proposed consent decree lodged ${formatDate(action.lodged_date)}`
        : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function FederalActionLinks({ action }: { action: IncidentRelatedFederalAction | FederalSettlement }) {
  const incidents =
    "incidents" in action
      ? action.incidents.map((item) => item.incident_id)
      : action.related_incident_ids.length > 0
        ? action.related_incident_ids
        : action.incident_id
          ? [action.incident_id]
          : [];
  const cases = "incidents" in action ? action.case_ids : action.case_ids;
  const operators = action.operators;
  if (incidents.length === 0 && cases.length === 0 && operators.length === 0) return null;
  return (
    <p className="note">
      {incidents.map((id, index) => (
        <span key={id}>
          {index > 0 ? " · " : "Incident "}
          <Link href={`/records/${encodeURIComponent(id)}`}>{id}</Link>
        </span>
      ))}
      {cases.map((cpf, index) => (
        <span key={cpf}>
          {incidents.length > 0 || index > 0 ? " · " : null}
          <Link href={`/records/${encodeURIComponent(cpf)}`}>{cpf}</Link>
        </span>
      ))}
      {operators.map((operator) => (
        <span key={operator.opid}>
          {" · "}
          <Link href={`/operators/${encodeURIComponent(operator.opid)}`}>
            {operator.name} · OpID {operator.opid}
          </Link>
        </span>
      ))}
    </p>
  );
}
