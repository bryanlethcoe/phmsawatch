import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Pager } from "@/components/pager";
import { RecordList } from "@/components/record-list";
import { YearField } from "@/components/year-field";
import { cfrCitationLabel, cfrRedirectTarget, isPartOnlyCitation } from "@/lib/cfr";
import { ecfrLinkLabel, ecfrUrl } from "@/lib/ecfr";
import { getCfrSectionPage } from "@/lib/data";
import { formatMoney, formatNumber, safeDecode } from "@/lib/format";
import { formatSignedPercent } from "@/lib/penalty";
import { PAGE_SIZE, pageHref, parsePage } from "@/lib/paging";
import { CFR_PART_LABELS, parseSearchFilters } from "@/lib/records";

function redirectQuotedSlug(raw: string, year: string): void {
  const target = cfrRedirectTarget(raw);
  if (!target) return;
  redirect(year ? `${target}?year=${encodeURIComponent(year)}` : target);
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const { section } = await params;
  const query = await searchParams;
  const filters = parseSearchFilters(query);
  redirectQuotedSlug(section, filters.year);
  const match = await getCfrSectionPage(safeDecode(section), filters.year, parsePage(query));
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

export default async function CfrSectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { section: raw } = await params;
  const query = await searchParams;
  const filters = parseSearchFilters(query);
  redirectQuotedSlug(raw, filters.year);
  const data = await getCfrSectionPage(safeDecode(raw), filters.year, parsePage(query));
  if (!data) notFound();
  const match = data.section;
  const partOnly = isPartOnlyCitation(match.section);
  const regulationUrl = ecfrUrl(match.section);
  const heading = partOnly ? cfrCitationLabel(match.section) : `§${match.section}`;
  const assessedPercent = formatSignedPercent(match.assessed_penalty, match.proposed_penalty);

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
        <p className="lede">
          Cited in {formatNumber(match.count)} enforcement {match.count === 1 ? "case" : "cases"} across{" "}
          {formatNumber(match.operator_count)} {match.operator_count === 1 ? "operator" : "operators"}
          {filters.year ? ` in ${filters.year}` : ""}.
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
        <form className="inline-filters" action={`/cfr/${match.slug}`} method="get">
          <YearField id="cfr-year" years={data.years} value={filters.year} />
          <button className="button" type="submit">
            Apply
          </button>
          {filters.year ? <Link href={`/cfr/${match.slug}`}>All years</Link> : null}
        </form>
        <div style={{ marginTop: "1.2rem" }}>
          <RecordList records={data.records} empty={partOnly ? "No cases cite this part." : "No cases cite this section."} />
          <Pager
            page={data.page}
            pageSize={PAGE_SIZE}
            total={data.total}
            hrefFor={(next) => pageHref(`/cfr/${match.slug}`, filters.year ? { year: filters.year } : {}, next)}
          />
        </div>
        {regulationUrl ? (
          <p className="source-line">
            <a href={regulationUrl} target="_blank" rel="noopener noreferrer">
              {ecfrLinkLabel(match.section)}
            </a>
          </p>
        ) : null}
      </div>
    </div>
  );
}
