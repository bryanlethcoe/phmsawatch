import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NrcDisclaimer } from "@/components/nrc-disclaimer";
import { TimelineChain } from "@/components/timeline-chain";
import { safeDecode } from "@/lib/format";
import { nrcHref } from "@/lib/nrc-display";
import { isNrcTimelineId } from "@/lib/timelines";
import { loadNrcTimeline } from "@/lib/timelines-data";

export const revalidate = 604800;
export const dynamicParams = true;

export async function generateStaticParams(): Promise<Array<{ seqnos: string }>> {
  return [];
}

export async function generateMetadata({ params }: { params: Promise<{ seqnos: string }> }): Promise<Metadata> {
  const { seqnos } = await params;
  const decoded = safeDecode(seqnos);
  if (!isNrcTimelineId(decoded)) return { title: "Timeline not found" };
  return {
    title: `Timeline NRC ${decoded}`,
    description: `Stored PHMSA links for NRC initial notification ${decoded}.`,
    alternates: { canonical: `/timelines/nrc/${encodeURIComponent(decoded)}` },
  };
}

export default async function NrcTimelinePage({ params }: { params: Promise<{ seqnos: string }> }) {
  const { seqnos } = await params;
  const decoded = safeDecode(seqnos);
  if (!isNrcTimelineId(decoded)) notFound();
  const loaded = await loadNrcTimeline(decoded);
  if (loaded.events.length === 0) notFound();

  return (
    <div className="page">
      <div className="wrap" style={{ maxWidth: "860px" }}>
        <p className="crumbs">
          <Link href="/timelines">Timelines</Link>
          {" / "}
          <Link href={nrcHref(decoded)}>NRC {decoded}</Link>
        </p>
        <NrcDisclaimer />
        <p className="kicker">Incident-to-enforcement timeline</p>
        <h1 className="page-title">NRC {decoded}</h1>
        <p className="lede">
          A PHMSA incident is included only when that filing stores this NRC report number. Company name and date are not used
          to attach a filing. The chain stays open while any citing case is still open.
        </p>
        {loaded.events.map((event) => (
          <TimelineChain key={event.id} event={event} heading={loaded.events.length > 1 ? event.id : undefined} />
        ))}
      </div>
    </div>
  );
}
