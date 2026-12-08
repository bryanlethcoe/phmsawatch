import type { Metadata } from "next";
import Link from "next/link";
import { listFamilies } from "@/lib/company-read";
import { indexByCompany } from "@/lib/foia-group";
import { foiaCatalog } from "@/lib/foia-read";
import { formatNumber } from "@/lib/format";

export const metadata: Metadata = {
  title: "FOIA reading room",
  description: "Pipeline records posted in PHMSA's FOIA Electronic Reading Room, linked to the cases and incidents on PHMSA Watch.",
  alternates: { canonical: "/foia" },
};

export default async function FoiaIndexPage() {
  const [items, families] = await Promise.all([foiaCatalog(), listFamilies()]);
  const sections = indexByCompany(items, families);
  const total = sections.reduce((sum, section) => sum + section.documents.length, 0);

  return (
    <div className="page">
      <div className="wrap">
        <p className="kicker">PHMSA FOIA Electronic Reading Room</p>
        <h1 className="page-title">FOIA reading room</h1>
        <p className="lede">
          Pipeline files PHMSA has posted in Category 4 of its electronic reading room. Each link leaves this site and opens the PHMSA page.
        </p>
        <p className="note">
          {formatNumber(total)} {total === 1 ? "document" : "documents"}. Grouped by operators sharing PHMSA safety programs. Exact copies of documents already on a case page are not listed.
        </p>
        {sections.map((section) => (
          <section key={section.slug ?? section.operatorOpid ?? "unmatched"} style={{ marginTop: "1.4rem" }} aria-labelledby={section.slug ?? section.operatorOpid ?? "unmatched"}>
            <h2 id={section.slug ?? section.operatorOpid ?? "unmatched"} className="kicker">
              {section.slug ? (
                <Link href={`/companies/${section.slug}`}>{section.title}</Link>
              ) : section.operatorOpid ? (
                <Link href={`/operators/${encodeURIComponent(section.operatorOpid)}`}>{section.title}</Link>
              ) : (
                section.title
              )}
              <span className="count"> {formatNumber(section.documents.length)}</span>
            </h2>
            {sectionGroups(section.documents).map((group) => (
              <div key={group.subheading ?? "files"}>
                {group.subheading ? <h3 className="kicker">{group.subheading}</h3> : null}
                <ul className="doc-list">
                  {group.documents.map((document) => (
                    <li key={document.id}>
                      <a href={document.pageUrl} target="_blank" rel="noopener noreferrer">
                        {document.title} ↗
                      </a>
                      {document.caseIds.length > 0 ? (
                        <p className="note">
                          {document.caseIds.map((id, index) => (
                            <span key={id}>
                              {index > 0 ? " · " : ""}
                              <Link href={`/records/${encodeURIComponent(id)}`}>{id}</Link>
                            </span>
                          ))}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}

function sectionGroups<T extends { subheading: string | null }>(documents: T[]): { subheading: string | null; documents: T[] }[] {
  const groups: { subheading: string | null; documents: T[] }[] = [];
  const ordered = [...documents.filter((document) => !document.subheading), ...documents.filter((document) => document.subheading)];
  for (const document of ordered) {
    const current = groups[groups.length - 1];
    if (current && current.subheading === document.subheading) current.documents.push(document);
    else groups.push({ subheading: document.subheading, documents: [document] });
  }
  return groups;
}
