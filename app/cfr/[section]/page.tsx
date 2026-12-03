import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RecordList } from "@/components/record-list";
import { getDataset } from "@/lib/data";
import { formatMoney, safeDecode } from "@/lib/format";
import { buildCfrIndex, CFR_PART_LABELS, findCfrSection, recordsCiting } from "@/lib/records";

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }): Promise<Metadata> {
  const { section } = await params;
  const dataset = await getDataset();
  const match = findCfrSection(buildCfrIndex(dataset.records), safeDecode(section));
  if (!match) return { title: "Section not found" };
  return {
    title: `49 CFR §${match.section}`,
    description: `PHMSA enforcement cases citing 49 CFR §${match.section}.`,
    alternates: { canonical: `/cfr/${match.slug}` },
  };
}

export default async function CfrSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const dataset = await getDataset();
  const index = buildCfrIndex(dataset.records);
  const match = findCfrSection(index, safeDecode(section));
  if (!match) notFound();
  const records = recordsCiting(dataset.records, match.section);

  return (
    <div className="page">
      <div className="wrap">
        <p className="crumbs">
          <Link href="/cfr">49 CFR</Link>
          {" / "}
          <span className="mono">{match.section}</span>
        </p>
        <p className="kicker">{CFR_PART_LABELS[match.part] ?? `Part ${match.part}`}</p>
        <h1 className="page-title">§{match.section}</h1>
        <p className="lede">
          Cited in {match.count} enforcement {match.count === 1 ? "case" : "cases"} across {match.operator_count}{" "}
          {match.operator_count === 1 ? "operator" : "operators"}.
          {match.proposed_penalty > 0 ? ` Proposed penalties on those cases total ${formatMoney(match.proposed_penalty)}.` : ""}
        </p>
        <div style={{ marginTop: "1.2rem" }}>
          <RecordList records={records} empty="No cases cite this section." />
        </div>
        <p className="source-line">
          <a href="https://www.ecfr.gov/current/title-49" rel="noopener noreferrer">
            Title 49 on eCFR
          </a>
        </p>
      </div>
    </div>
  );
}
