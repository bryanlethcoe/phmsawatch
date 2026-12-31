import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FoiaGroupedRecords } from "@/components/foia-reading-room";
import { NrcDisclaimer } from "@/components/nrc-disclaimer";
import { DualPager, Pager } from "@/components/pager";
import { RecordList } from "@/components/record-list";
import { getCompanyPage } from "@/lib/company-read";
import { detailCanonicalPath, detailPath, isCompanySlug, parseDetailVariant, type DetailVariant } from "@/lib/detail-params";
import { groupsForCompany } from "@/lib/foia-group";
import { foiaCatalog } from "@/lib/foia-read";
import { IncidentDamageLine } from "@/components/incident-damage";
import { formatCompactMoney, formatNumber, safeDecode } from "@/lib/format";
import { aggregatePenaltyText } from "@/lib/penalty";
import { PAGE_SIZE } from "@/lib/paging";
import { filterResolutionCases, formatOperatorResolutionLine, operatorResolutionLines } from "@/lib/case-resolution";
import { loadResolutionCases } from "@/lib/case-resolution-data";

export const revalidate = 604800;
export const dynamicParams = true;

export async function generateStaticParams(): Promise<Array<{ slug: string; variant?: string[] }>> {
  return [];
}

async function readCompanyRequest(params: {
  slug: string;
  variant?: string[];
}): Promise<{ slug: string; variant: DetailVariant }> {
  const slug = safeDecode(params.slug);
  if (!isCompanySlug(slug)) notFound();
  const variant = parseDetailVariant(params.variant, { year: false });
  if (!variant) notFound();
  const bounce = detailCanonicalPath(`/companies/${slug}`, params.variant, variant);
  if (bounce) redirect(bounce);
  return { slug, variant };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; variant?: string[] }>;
}): Promise<Metadata> {
  const { slug, variant } = await readCompanyRequest(await params);
  const company = await getCompanyPage(slug, variant.page, variant.npage);
  if (!company) return { title: "Company not found" };
  return {
    title: company.family.display_name,
    description: `Operators sharing PHMSA safety programs with ${company.family.display_name}. ${company.family.opid_count} OpIDs.`,
    alternates: { canonical: `/companies/${company.family.slug}` },
  };
}

export default async function CompanyPage({ params }: { params: Promise<{ slug: string; variant?: string[] }> }) {
  const { slug, variant } = await readCompanyRequest(await params);
  const company = await getCompanyPage(slug, variant.page, variant.npage);
  if (!company) notFound();
  const asOf = company.dataAsOf ? company.dataAsOf.slice(0, 10) : "the file date";
  const family = company.family;
  const foia = groupsForCompany(await foiaCatalog(), family);
  const penaltyCompact = aggregatePenaltyText(
    company.proposedPenalty,
    company.assessedPenalty,
    company.assessedCases,
    formatCompactMoney,
  );
  const base = `/companies/${family.slug}`;
  const resolutionLoad = await loadResolutionCases();
  const resolutionLines = operatorResolutionLines(
    filterResolutionCases(resolutionLoad.records, {
      opids: family.members.filter((member) => !member.excluded).map((member) => member.opid),
    }),
    () => "#company-enforcement",
  );

  return (
    <div className="page">
      <div className="wrap">
        <p className="crumbs">
          <Link href="/companies">Companies</Link>
          {" / "}
          <span>{family.display_name}</span>
        </p>
        <p className="kicker">Operators sharing PHMSA safety programs</p>
        <h1 className="page-title">{family.display_name}</h1>
        <p className="lede">
          <span className="kicker">Enforcement</span>
          {formatNumber(company.enforcement)} {company.enforcement === 1 ? "case" : "cases"}
          {penaltyCompact ? ` · ${penaltyCompact}` : ""}
          {` · ${formatNumber(family.opid_count)} OpIDs`}
        </p>
        <IncidentDamageLine
          amount={company.propertyDamage}
          incidents={company.propertyDamageIncidents}
          incidentFilings={company.incidents}
        />
        <p className="note">
          {formatNumber(company.incidents)} incident {company.incidents === 1 ? "filing" : "filings"}.
        </p>
        {resolutionLines.length > 0 ? (
          <ul className="resolution-lines">
            {resolutionLines.map((line) => (
              <li key={line.kind}>
                <Link href={line.href}>{formatOperatorResolutionLine(line)}</Link>
                {" · operators sharing PHMSA safety programs"}
              </li>
            ))}
          </ul>
        ) : null}
        <p className="note">
          PHMSA says this data does not imply a financial or legal relationship. This is a current snapshot as of {asOf}. Each record keeps the name it was filed under.
        </p>

        <section style={{ marginTop: "1.2rem" }} aria-labelledby="members">
          <h2 id="members" className="kicker">
            Member OpIDs
          </h2>
          <ul className="doc-list">
            {family.members.map((member) => (
              <li key={member.opid}>
                <Link href={`/operators/${encodeURIComponent(member.opid)}`}>
                  <span className="mono">{member.opid}</span>
                  {member.name ? ` · ${member.name}` : ""}
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {company.years.length > 0 ? (
          <section style={{ marginTop: "1.2rem" }} aria-labelledby="by-year">
            <h2 id="by-year" className="kicker">
              Counts by year
            </h2>
            <table className="materials">
              <thead>
                <tr>
                  <th>Year</th>
                  <th>Incidents</th>
                  <th>Enforcement</th>
                  <th>NRC</th>
                </tr>
              </thead>
              <tbody>
                {company.years.map((year) => (
                  <tr key={year.year}>
                    <td>{year.year}</td>
                    <td>{formatNumber(year.incidents)}</td>
                    <td>{formatNumber(year.enforcement)}</td>
                    <td>{formatNumber(year.nrc)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : null}

        <div className="split" style={{ marginTop: "1.5rem" }}>
          <section aria-labelledby="company-incidents">
            <div className="section-head">
              <h2 id="company-incidents">Incident / accident filings</h2>
              <span className="count">{formatNumber(company.incidents)}</span>
            </div>
            <RecordList records={company.incidentRecords} empty="No incident filings for these OpIDs." />
          </section>
          <section aria-labelledby="company-enforcement">
            <div className="section-head">
              <h2 id="company-enforcement">Enforcement</h2>
              <span className="count">{formatNumber(company.enforcement)}</span>
            </div>
            <RecordList records={company.enforcementRecords} empty="No enforcement cases for these OpIDs." />
          </section>
        </div>
        <DualPager
          page={company.page}
          pageSize={PAGE_SIZE}
          enforcementTotal={company.enforcement}
          incidentTotal={company.incidents}
          hrefFor={(next) => detailPath(base, { page: next, npage: company.nrcPage > 1 ? company.nrcPage : 1 })}
        />

        <FoiaGroupedRecords groups={foia} heading="FOIA reading room records" />

        <section aria-labelledby="company-nrc" style={{ marginTop: "1.6rem" }}>
          <div className="section-head">
            <h2 id="company-nrc">NRC initial notifications</h2>
            <span className="count">{formatNumber(company.nrcTotal)}</span>
          </div>
          <NrcDisclaimer />
          <p className="note">Name match only. These are unverified initial reports, not PHMSA filings.</p>
          <RecordList records={company.nrcRecords} empty="No NRC initial notifications matched these operator names." />
          <Pager
            page={company.nrcPage}
            pageSize={PAGE_SIZE}
            total={company.nrcTotal}
            label="NRC notification pagination"
            hrefFor={(next) => detailPath(base, { page: company.page, npage: next })}
          />
        </section>
      </div>
    </div>
  );
}
