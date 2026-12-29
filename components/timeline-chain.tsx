import Link from "next/link";
import { SiteLink } from "@/components/site-link";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { isExternalHref } from "@/lib/links";
import { chainStatusLabel, type TimelineEvent } from "@/lib/timelines";

export function TimelineChain({ event, heading }: { event: TimelineEvent; heading?: string }) {
  return (
    <article className="timeline-event">
      {heading ? <h2 className="timeline-event-title">{heading}</h2> : null}
      <p className="kicker">{chainStatusLabel(event.status)}</p>
      <ol className="timeline-steps">
        {event.steps.map((step, index) => (
          <li key={`${step.kind}-${step.label}-${index}`} className={step.kind === "gap" ? "timeline-gap" : undefined}>
            <p className="timeline-date">{step.date ? <time dateTime={step.date}>{formatDate(step.date)}</time> : "Date not stored"}</p>
            <p className="timeline-label">{step.label}</p>
            <p className="timeline-detail">
              {step.href ? (
                isExternalHref(step.href) ? (
                  <SiteLink href={step.href}>{step.detail}</SiteLink>
                ) : (
                  <Link href={step.href}>{step.detail}</Link>
                )
              ) : (
                step.detail
              )}
            </p>
          </li>
        ))}
      </ol>
      {event.incident?.loaded && event.incident.property_damage != null ? (
        <p className="note">Property damage {formatMoney(event.incident.property_damage)}</p>
      ) : null}
      {event.cases.some((item) => item.opid && event.incident?.opid && item.opid !== event.incident.opid) ? (
        <p className="note">
          The enforcement case and the incident filing store different operator IDs. The timeline keeps the stored incident link
          and does not treat the names as a match.
        </p>
      ) : null}
    </article>
  );
}

export function TimelineEventCard({ event }: { event: TimelineEvent }) {
  return (
    <li className="timeline-card">
      <p className="kicker">{chainStatusLabel(event.status)}</p>
      <p>
        <Link href={event.href}>{event.incident?.report_id ?? event.id}</Link>
        {event.latest_date ? ` · ${formatDate(event.latest_date)}` : ""}
      </p>
      <p className="note">
        {event.operator_name ?? "Operator not stored"}
        {event.opid ? ` · OpID ${event.opid}` : ""}
        {event.cases.length > 0
          ? ` · ${formatNumber(event.cases.length)} citing ${event.cases.length === 1 ? "case" : "cases"}`
          : " · No citing enforcement case"}
      </p>
    </li>
  );
}
