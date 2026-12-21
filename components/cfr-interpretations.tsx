import Link from "next/link";
import { interpretationIndex } from "@/lib/interpretation-index";
import { interpretationHref, interpretationsForCfrSection } from "@/lib/interpretations";
import { formatDate, formatNumber } from "@/lib/format";

export function CfrInterpretations({ section }: { section: string }) {
  const letters = interpretationsForCfrSection(interpretationIndex, section);
  if (letters.length === 0) return null;

  return (
    <section className="cfr-interpretations" aria-labelledby="cfr-interpretations">
      <div className="section-head">
        <h2 id="cfr-interpretations">Pipeline Letters of Interpretation</h2>
        <span className="count">
          {formatNumber(letters.length)} {letters.length === 1 ? "letter" : "letters"}
        </span>
      </div>
      <p className="note">
        OPS letters that cite this section. Each letter answers a specific request and is not generally applicable.
      </p>
      <div className="table-scroll">
        <table className="materials interpretation-table">
          <thead>
            <tr>
              <th>Ref ID</th>
              <th>Date</th>
              <th>Company</th>
            </tr>
          </thead>
          <tbody>
            {letters.map((letter) => (
              <tr key={letter.slug}>
                <td>
                  <Link href={interpretationHref(letter.slug)}>{letter.ref_id}</Link>
                  {letter.withdrawn ? <span className="bulletin-badge withdrawn interpretation-inline-badge">Withdrawn</span> : null}
                </td>
                <td>
                  <time dateTime={letter.date}>{formatDate(letter.date)}</time>
                </td>
                <td>{letter.company ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
