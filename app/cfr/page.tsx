import type { Metadata } from "next";
import Link from "next/link";
import { Pager } from "@/components/pager";
import { getCfrIndex } from "@/lib/data";
import { formatNumber } from "@/lib/format";
import { PAGE_SIZE, pageHref, parsePage } from "@/lib/paging";
import { cfrCitationText } from "@/lib/cfr";
import { cfrSectionSummary } from "@/lib/ecfr";
import { cfrHref } from "@/lib/records";

export const metadata: Metadata = {
  title: "49 CFR citations",
  description: "49 CFR sections most often cited in tracked PHMSA pipeline enforcement cases.",
  alternates: { canonical: "/cfr" },
};

export default async function CfrPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const index = await getCfrIndex(parsePage(params));

  return (
    <div className="page">
      <div className="wrap">
        <p className="kicker">Citation index</p>
        <h1 className="page-title">49 CFR sections</h1>
        <p className="lede">
          Sections cited in the enforcement cases tracked here, mostly Parts 191, 192, 193, and 195. Each section page lists every case that cites it.
        </p>

        <section aria-labelledby="most-cited" style={{ marginTop: "1.4rem" }}>
          <div className="section-head">
            <h2 id="most-cited">Most cited</h2>
            <span className="count">{formatNumber(index.total)} sections</span>
          </div>
          <div className="table-scroll">
            <table className="table-index table-labeled">
              <thead>
                <tr>
                  <th>Section</th>
                  <th>Summary</th>
                  <th className="num">Cases</th>
                  <th className="num">Operators</th>
                </tr>
              </thead>
              <tbody>
                {index.top.map((entry) => (
                  <tr key={entry.section}>
                    <td className="cite">
                      <Link href={cfrHref(entry.section)} className="mono">
                        {cfrCitationText(entry.section)}
                      </Link>
                    </td>
                    <td className="summary">{cfrSectionSummary(entry.section) ?? "—"}</td>
                    <td className="num">{formatNumber(entry.count)}</td>
                    <td className="num">{formatNumber(entry.operator_count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="all-sections" style={{ marginTop: "1.6rem" }}>
          <h2 id="all-sections" className="section-head" style={{ display: "block" }}>
            <span style={{ fontFamily: "var(--font-newsreader), Georgia, serif", fontSize: "1.35rem" }}>All sections</span>
          </h2>
          {index.sections.length === 0 ? (
            <p className="note">No cited sections on this page.</p>
          ) : (
            <div className="table-scroll">
              <table className="table-index table-labeled">
                <thead>
                  <tr>
                    <th>Section</th>
                    <th>Summary</th>
                    <th className="num">Cases</th>
                    <th className="num">Operators</th>
                  </tr>
                </thead>
                <tbody>
                  {index.sections.map((entry) => (
                    <tr key={entry.section}>
                      <td className="cite">
                        <Link href={cfrHref(entry.section)} className="mono">
                          {cfrCitationText(entry.section)}
                        </Link>
                      </td>
                      <td className="summary">{cfrSectionSummary(entry.section) ?? "—"}</td>
                      <td className="num">{formatNumber(entry.count)}</td>
                      <td className="num">{formatNumber(entry.operator_count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager page={index.page} pageSize={PAGE_SIZE} total={index.total} hrefFor={(next) => pageHref("/cfr", {}, next)} />
        </section>

        {index.parts.length > 0 ? (
          <section aria-labelledby="part-level" style={{ marginTop: "1.6rem" }}>
            <h2 id="part-level" className="section-head" style={{ display: "block" }}>
              <span style={{ fontFamily: "var(--font-newsreader), Georgia, serif", fontSize: "1.35rem" }}>Part-level citations</span>
            </h2>
            <p className="note">These entries cite a part in general. They are not included in the most-cited ranking.</p>
            <div className="table-scroll">
              <table className="table-index table-labeled">
                <thead>
                  <tr>
                    <th>Citation</th>
                    <th>Summary</th>
                    <th className="num">Cases</th>
                    <th className="num">Operators</th>
                  </tr>
                </thead>
                <tbody>
                  {index.parts.map((entry) => (
                    <tr key={entry.section}>
                      <td className="cite">
                        <Link href={cfrHref(entry.section)} className="mono">
                          {cfrCitationText(entry.section)}
                        </Link>
                      </td>
                      <td className="summary">{cfrSectionSummary(entry.section) ?? "—"}</td>
                      <td className="num">{formatNumber(entry.count)}</td>
                      <td className="num">{formatNumber(entry.operator_count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
