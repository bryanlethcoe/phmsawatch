import type { Metadata } from "next";
import Link from "next/link";
import { Pager } from "@/components/pager";
import { listCompanies } from "@/lib/company-read";
import { formatNumber } from "@/lib/format";
import { PAGE_SIZE, pageHref, parsePage } from "@/lib/paging";

export const metadata: Metadata = {
  title: "Companies",
  description: "Operators grouped by shared PHMSA safety programs. This does not imply a financial or legal relationship.",
  alternates: { canonical: "/companies" },
};

export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const rawQuery = params.q;
  const q = (Array.isArray(rawQuery) ? rawQuery[0] : rawQuery ?? "").trim().slice(0, 200);
  const directory = await listCompanies(q, parsePage(params));
  const asOf = directory.dataAsOf ? directory.dataAsOf.slice(0, 10) : "the file date";

  return (
    <div className="page">
      <div className="wrap">
        <p className="kicker">Operators sharing PHMSA safety programs</p>
        <h1 className="page-title">Companies</h1>
        <p className="lede">
          Operators that follow the same PHMSA safety programs are listed together. PHMSA says this data does not imply a financial or legal relationship.
        </p>
        <form className="search-box" action="/companies" method="get" role="search" aria-label="Find a company">
          <div className="search-primary">
            <label className="field-label" htmlFor="company-search">
              Find a company
              <input id="company-search" className="field" name="q" defaultValue={q} placeholder="Name or OpID" />
            </label>
            <button className="button" type="submit">
              Search
            </button>
          </div>
          {q ? (
            <p className="note" style={{ marginTop: "0.7rem" }}>
              <Link href="/companies">Clear search</Link>
            </p>
          ) : null}
        </form>
        <p className="count" style={{ marginTop: "0.85rem" }}>
          {formatNumber(directory.total)} companies
        </p>
        <table className="materials" style={{ marginTop: "0.6rem" }}>
          <thead>
            <tr>
              <th>Company</th>
              <th>OPIDs</th>
              <th>Incidents</th>
              <th>Enforcement</th>
            </tr>
          </thead>
          <tbody>
            {directory.companies.map((company) => (
              <tr key={company.slug}>
                <td>
                  <Link href={`/companies/${company.slug}`}>{company.display_name}</Link>
                </td>
                <td>{formatNumber(company.opid_count)}</td>
                <td>{formatNumber(company.incidents)}</td>
                <td>{formatNumber(company.enforcement)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {directory.companies.length === 0 ? <p className="note">No company matches that search.</p> : null}
        <Pager page={directory.page} pageSize={PAGE_SIZE} total={directory.total} hrefFor={(next) => pageHref("/companies", q ? { q } : {}, next)} />
        <p className="note" style={{ marginTop: "1rem" }}>
          Current snapshot as of {asOf}. Each record keeps the operator name it was filed under. Grouped by shared PHMSA safety programs, not by ownership.
        </p>
      </div>
    </div>
  );
}
