import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TimelineChain, TimelineEventCard } from "@/components/timeline-chain";
import { isOperatorOpid } from "@/lib/detail-params";
import { formatMoney, formatNumber, safeDecode } from "@/lib/format";
import { operatorHref } from "@/lib/records";
import { loadOperatorTimeline } from "@/lib/timelines-data";

export const revalidate = 604800;
export const dynamicParams = true;

export async function generateStaticParams(): Promise<Array<{ opid: string }>> {
  return [];
}

export async function generateMetadata({ params }: { params: Promise<{ opid: string }> }): Promise<Metadata> {
  const { opid } = await params;
  const decoded = safeDecode(opid);
  if (!isOperatorOpid(decoded)) return { title: "Operator timeline not found" };
  const loaded = await loadOperatorTimeline(decoded);
  if (!loaded) return { title: "Operator timeline not found" };
  return {
    title: `${loaded.operator_name} timeline`,
    description: `Stored NRC, incident, and enforcement links for ${loaded.operator_name}, PHMSA OpID ${loaded.opid}.`,
    alternates: { canonical: `/timelines/operators/${encodeURIComponent(loaded.opid)}` },
  };
}

export default async function OperatorTimelinePage({ params }: { params: Promise<{ opid: string }> }) {
  const { opid } = await params;
  const decoded = safeDecode(opid);
  if (!isOperatorOpid(decoded)) notFound();
  const loaded = await loadOperatorTimeline(decoded);
  if (!loaded) notFound();
  const stats = loaded.stats;

  return (
    <div className="page">
      <div className="wrap">
        <p className="crumbs">
          <Link href="/timelines">Timelines</Link>
          {" / "}
          <Link href={operatorHref(loaded.opid)}>{loaded.operator_name}</Link>
        </p>
        <p className="kicker">OpID {loaded.opid}</p>
        <h1 className="page-title">{loaded.operator_name} timeline</h1>
        <p className="lede">
          Linked events for this operator ID. An event stays on this timeline when the incident filing or the citing enforcement
          case stores this OpID. Name matching is not used.
        </p>
        <p className="note">
          <Link href="/timelines/compare">Compare with another operator</Link>
          {" · "}
          <Link href={operatorHref(loaded.opid)}>Operator filings</Link>
        </p>

        <dl className="metrics">
          <div>
            <dt>Complete chains</dt>
            <dd>{formatNumber(stats.completeChains)}</dd>
          </div>
          <div>
            <dt>Open enforcement</dt>
            <dd>{formatNumber(stats.openEnforcement)}</dd>
          </div>
          <div>
            <dt>Partial chains</dt>
            <dd>{formatNumber(stats.partialChains)}</dd>
          </div>
          <div>
            <dt>Citing cases</dt>
            <dd>{formatNumber(stats.linkedCases)}</dd>
          </div>
          <div>
            <dt>NRC-linked incidents with no citing case</dt>
            <dd>{formatNumber(stats.nrcIncidentWithoutEnforcement)}</dd>
          </div>
        </dl>
        <p className="note">
          Assessed civil penalties on citing cases: {stats.assessedCases > 0 ? formatMoney(stats.assessed) : "none stored"}
          {stats.assessedCases > 0 ? ` across ${formatNumber(stats.assessedCases)} ${stats.assessedCases === 1 ? "case" : "cases"}` : ""}.
          Property damage on cited incident filings:{" "}
          {stats.propertyDamageIncidents > 0 ? formatMoney(stats.propertyDamage) : "none stored"}
          {stats.propertyDamageIncidents > 0
            ? ` across ${formatNumber(stats.propertyDamageIncidents)} ${stats.propertyDamageIncidents === 1 ? "incident" : "incidents"}`
            : ""}
          . These figures stay separate.
        </p>

        <section className="outcome-block" aria-labelledby="linked-operator-events">
          <h2 id="linked-operator-events">Events with a citing enforcement case</h2>
          {loaded.events.length === 0 ? (
            <p className="note">No enforcement case stored for this operator cites an incident report number.</p>
          ) : (
            loaded.events.map((event) => <TimelineChain key={event.id} event={event} heading={event.id} />)
          )}
        </section>

        <section className="outcome-block" aria-labelledby="nrc-only-events">
          <h2 id="nrc-only-events">NRC-linked incidents with no citing case</h2>
          <p className="note">
            These incident filings store an NRC report number. No loaded enforcement case cites the incident report number.
          </p>
          {loaded.nrcOnly.length === 0 ? (
            <p className="note">No NRC-linked incident for this operator is waiting on a citing case in the loaded archive.</p>
          ) : (
            <>
              <ul className="timeline-card-list">
                {loaded.nrcOnly.slice(0, 25).map((event) => (
                  <TimelineEventCard key={event.id} event={event} />
                ))}
              </ul>
              {loaded.nrcOnly.length > 25 ? (
                <p className="note">
                  {formatNumber(loaded.nrcOnly.length - 25)} more NRC-linked incident{" "}
                  {loaded.nrcOnly.length - 25 === 1 ? "filing is" : "filings are"} omitted from this list. Open an incident
                  filing to reach its timeline.
                </p>
              ) : null}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
