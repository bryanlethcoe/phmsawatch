import type { Metadata } from "next";
import Link from "next/link";
import { getDataset } from "@/lib/data";
import { formatNumber } from "@/lib/format";
import { buildCfrIndex, CFR_PART_LABELS, cfrHref } from "@/lib/records";

export const metadata: Metadata = {
  title: "49 CFR citations",
  description: "49 CFR sections most often cited in tracked PHMSA pipeline enforcement cases.",
  alternates: { canonical: "/cfr" },
};

export default async function CfrPage() {
  const dataset = await getDataset();
  const index = buildCfrIndex(dataset.records);
  const parts = [...new Set(index.map((entry) => entry.part))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const top = index.slice(0, 8);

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
            <span className="count">{index.length} sections</span>
          </div>
          <div className="table-scroll">
            <table className="table-index">
              <thead>
                <tr>
                  <th>Section</th>
                  <th>Cases</th>
                  <th>Operators</th>
                </tr>
              </thead>
              <tbody>
                {top.map((entry) => (
                  <tr key={entry.section}>
                    <td>
                      <Link href={cfrHref(entry.section)} className="mono">
                        §{entry.section}
                      </Link>
                    </td>
                    <td>{formatNumber(entry.count)}</td>
                    <td>{formatNumber(entry.operator_count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {parts.map((part) => (
          <section key={part} aria-labelledby={`part-${part}`} style={{ marginTop: "1.6rem" }}>
            <h2 id={`part-${part}`} className="section-head" style={{ display: "block" }}>
              <span style={{ fontFamily: "var(--font-newsreader), Georgia, serif", fontSize: "1.35rem" }}>
                {CFR_PART_LABELS[part] ?? `Part ${part}`}
              </span>
            </h2>
            <table className="table-index">
              <thead>
                <tr>
                  <th>Section</th>
                  <th>Cases</th>
                  <th>Operators</th>
                </tr>
              </thead>
              <tbody>
                {index
                  .filter((entry) => entry.part === part)
                  .map((entry) => (
                    <tr key={entry.section}>
                      <td>
                        <Link href={cfrHref(entry.section)} className="mono">
                          §{entry.section}
                        </Link>
                      </td>
                      <td>{formatNumber(entry.count)}</td>
                      <td>{formatNumber(entry.operator_count)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </div>
  );
}
