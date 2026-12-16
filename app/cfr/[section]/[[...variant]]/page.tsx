import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Pager } from "@/components/pager";
import { RecordList } from "@/components/record-list";
import { YearField } from "@/components/year-field";
import { cfrCitationLabel, cfrRedirectTarget, isPartOnlyCitation } from "@/lib/cfr";
import { detailCanonicalPath, detailPath, isCfrSectionParam, parseDetailVariant, type DetailVariant } from "@/lib/detail-params";
import { ecfrLinkLabel, ecfrUrl } from "@/lib/ecfr";
import { getCfrSectionPage } from "@/lib/data";
import { formatMoney, formatNumber, safeDecode } from "@/lib/format";
import { formatSignedPercent } from "@/lib/penalty";
import { PAGE_SIZE } from "@/lib/paging";
import { CFR_PART_LABELS } from "@/lib/records";

export const revalidate = 604800;
export const dynamicParams = true;

export async function generateStaticParams(): Promise<Array<{ section: string; variant?: string[] }>> {
  return [];
}

async function readCfrRequest(params: { section: string; variant?: string[] }): Promise<{ section: string; variant: DetailVariant }> {
  const section = safeDecode(params.section);
  if (!isCfrSectionParam(section)) notFound();
  const variant = parseDetailVariant(params.variant, { npage: false });
  if (!variant) notFound();
  const quoted = cfrRedirectTarget(params.section);
  if (quoted) redirect(detailPath(quoted, variant));
  const bounce = detailCanonicalPath(`/cfr/${section}`, params.variant, variant);
  if (bounce) redirect(bounce);
  return { section, variant };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ section: string; variant?: string[] }>;
}): Promise<Metadata> {
  const { section, variant } = await readCfrRequest(await params);
  const match = await getCfrSectionPage(section, variant.year, variant.page);
  if (!match) return { title: "Section not found" };
  const partOnly = isPartOnlyCitation(match.section.section);
  const label = partOnly ? cfrCitationLabel(match.section.section) : `§${match.section.section}`;
  return {
    title: `49 CFR ${label}`,
    description: partOnly
      ? `PHMSA enforcement cases that cite 49 CFR ${label}.`
      : `PHMSA enforcement cases citing 49 CFR ${label}.`,
    alternates: { canonical: `/cfr/${match.section.slug}` },
  };
}

export default async function CfrSectionPage({ params }: { params: Promise<{ section: string; variant?: string[] }> }) {
  const { section, variant } = await readCfrRequest(await params);
  const data = await getCfrSectionPage(section, variant.year, variant.page);
  if (!data) notFound();
  const match = data.section;
  const partOnly = isPartOnlyCitation(match.section);
  const regulationUrl = ecfrUrl(match.section);
  const heading = partOnly ? cfrCitationLabel(match.section) : `§${match.section}`;
  const assessedPercent = formatSignedPercent(match.assessed_penalty, match.proposed_penalty);
  const base = `/cfr/${match.slug}`;

  return (
    <div className="page">
      <div className="wrap">
        <p className="crumbs">
          <Link href="/cfr">49 CFR</Link>
          {" / "}
          <span className="mono">{heading}</span>
        </p>
        <p className="kicker">{CFR_PART_LABELS[match.part] ?? `Part ${match.part}`}</p>
        <h1 className="page-title">{heading}</h1>
        {regulationUrl ? (
          <p className="ecfr-line">
            <a href={regulationUrl} target="_blank" rel="noopener noreferrer">
              {ecfrLinkLabel(match.section)}
            </a>
          </p>
        ) : null}
        <p className="lede">
          Cited in {formatNumber(match.count)} enforcement {match.count === 1 ? "case" : "cases"} across{" "}
          {formatNumber(match.operator_count)} {match.operator_count === 1 ? "operator" : "operators"}
          {variant.year ? ` in ${variant.year}` : ""}.
          {match.proposed_penalty > 0 ? ` Proposed penalties on those cases total ${formatMoney(match.proposed_penalty)}.` : ""}
          {match.assessed_cases > 0
            ? ` Assessed civil penalties on those cases total ${formatMoney(match.assessed_penalty)}${assessedPercent ? ` (${assessedPercent})` : ""}.`
            : ""}
        </p>
        {partOnly && data.alsoSpecific != null ? (
          <p className="note">
            {"PHMSA's older records often list the part number before the specific sections. "}
            {formatNumber(data.alsoSpecific)} of these{" "}
            {formatNumber(match.count)} cases also cite a specific section.
          </p>
        ) : null}
        <form className="inline-filters" action={base} method="get">
          <YearField id="cfr-year" years={data.years} value={variant.year} />
          <button className="button" type="submit">
            Apply
          </button>
          {variant.year ? <Link href={base}>All years</Link> : null}
        </form>
        <div style={{ marginTop: "1.2rem" }}>
          <RecordList records={data.records} empty={partOnly ? "No cases cite this part." : "No cases cite this section."} />
          <Pager
            page={data.page}
            pageSize={PAGE_SIZE}
            total={data.total}
            hrefFor={(next) => detailPath(base, { year: variant.year, page: next })}
          />
        </div>
      </div>
    </div>
  );
}
