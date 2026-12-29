import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TimelineChain } from "@/components/timeline-chain";
import { isStableRecordId } from "@/lib/public-cache";
import { safeDecode } from "@/lib/format";
import { operatorHref } from "@/lib/records";
import { loadTimelineEvent } from "@/lib/timelines-data";
import { operatorTimelineHref } from "@/lib/timelines";

export const revalidate = 604800;
export const dynamicParams = true;

export async function generateStaticParams(): Promise<Array<{ id: string }>> {
  return [];
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const decoded = safeDecode(id);
  if (!isStableRecordId(decoded) || decoded === "nrc" || decoded === "operators" || decoded === "compare") {
    return { title: "Timeline not found" };
  }
  const loaded = await loadTimelineEvent(decoded);
  if (!loaded.event) return { title: "Timeline not found" };
  return {
    title: `Timeline ${loaded.event.id}`,
    description: `Stored NRC, incident, and enforcement links for ${loaded.event.id}.`,
    alternates: { canonical: `/timelines/${encodeURIComponent(loaded.event.id)}` },
  };
}

export default async function TimelineEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const decoded = safeDecode(id);
  if (!isStableRecordId(decoded) || decoded === "nrc" || decoded === "operators" || decoded === "compare") notFound();
  const loaded = await loadTimelineEvent(decoded);
  if (!loaded.event) notFound();
  const events = loaded.related.length > 0 ? loaded.related : [loaded.event];

  return (
    <div className="page">
      <div className="wrap" style={{ maxWidth: "860px" }}>
        <p className="crumbs">
          <Link href="/timelines">Timelines</Link>
          {" / "}
          <span className="mono">{decoded}</span>
        </p>
        <p className="kicker">Incident-to-enforcement timeline</p>
        <h1 className="page-title">{events.length > 1 ? `${decoded} cited incident reports` : loaded.event.id}</h1>
        <p className="lede">
          Steps follow stored NRC report numbers, PHMSA Report_Number values, and verified incident links. A related federal
          action from a non-PHMSA source is shown when one is stored for the incident. A missing filing, NRC number, or citing
          case is shown as a gap. The chain stays open while any citing case is still open.
        </p>
        {loaded.event.opid ? (
          <p className="note">
            <Link href={operatorHref(loaded.event.opid)}>{loaded.event.operator_name}</Link>
            {" · "}
            <Link href={operatorTimelineHref(loaded.event.opid)}>Operator timeline</Link>
          </p>
        ) : null}
        {events.map((event) => (
          <TimelineChain key={event.id} event={event} heading={events.length > 1 ? event.id : undefined} />
        ))}
      </div>
    </div>
  );
}
