import type { FoiaGroup } from "@/lib/foia-group";
import { foiaFileName, foiaFileNameNeeded, foiaOpenUrl } from "@/lib/foia-link";
import type { FoiaRecordDocument } from "@/lib/foia-read";
import Link from "next/link";

export function FoiaReadingRoom({ documents }: { documents: FoiaRecordDocument[] }) {
  if (documents.length === 0) return null;
  return (
    <section className="documents" aria-labelledby="foia-docs">
      <h2 id="foia-docs">More from PHMSA&apos;s FOIA Electronic Reading Room</h2>
      <FoiaDocumentList documents={documents} />
      <p className="note">Source: {documents[0]?.source}</p>
    </section>
  );
}

export function FoiaGroupedRecords({ groups, heading }: { groups: FoiaGroup[]; heading: string }) {
  if (groups.length === 0) return null;
  return (
    <section className="documents" aria-labelledby="foia-groups">
      <h2 id="foia-groups">{heading}</h2>
      <p className="note">Source: PHMSA FOIA Electronic Reading Room. Operators sharing PHMSA safety programs.</p>
      {groups.map((group) => (
        <div key={group.key} style={{ marginTop: "0.9rem" }}>
          <h3 className="kicker">
            {group.href ? <Link href={group.href}>{group.label}</Link> : group.label}
          </h3>
          <FoiaDocumentList documents={group.documents} />
        </div>
      ))}
    </section>
  );
}

function FoiaDocumentList({ documents }: { documents: FoiaRecordDocument[] }) {
  return (
    <ul className="doc-list">
      {documents.map((document) => {
        const badges = [
          document.matchConfidence === "medium" ? "Likely related" : null,
          document.isScanned ? "Scanned" : null,
          document.operatorRedacted ? "Operator-redacted" : null,
          document.isCompilation ? "Compilation" : null,
        ].filter((badge): badge is string => Boolean(badge));
        const meta = [document.documentDate, formatBytes(document.sizeBytes), formatPages(document.pageCount)].filter(Boolean);
        return (
          <li key={document.id}>
            <FoiaFileLink document={document} documents={documents} />
            {meta.length > 0 ? <p className="note">{meta.join(" · ")}</p> : null}
            {badges.length > 0 ? (
              <ul className="chips">
                {badges.map((badge) => (
                  <li key={badge}>
                    <span className="chip">{badge}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {document.note ? <p className="note">{document.note}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}

export function FoiaFileLink({
  document,
  documents,
}: {
  document: FoiaRecordDocument;
  documents: Array<Pick<FoiaRecordDocument, "title" | "pageUrl">>;
}) {
  const href = foiaOpenUrl(document.fileUrl, document.pageUrl);
  const name = foiaFileName(document.fileName, document.fileUrl);
  const showName = foiaFileNameNeeded(documents, document) && name !== document.title;
  const listing = document.pageUrl !== href ? document.pageUrl : "";
  return (
    <>
      <a href={href} target="_blank" rel="noopener noreferrer">
        {document.title} ↗
      </a>
      {showName ? <p className="note">{name}</p> : null}
      {showName && listing ? (
        <p className="note">
          <a href={listing} target="_blank" rel="noopener noreferrer">
            from PHMSA listing page
          </a>
        </p>
      ) : null}
    </>
  );
}

function formatBytes(bytes: number | null): string | null {
  if (bytes == null || bytes <= 0) return null;
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  if (bytes >= 1_000) return `${Math.round(bytes / 1_000)} KB`;
  return `${bytes} B`;
}

function formatPages(pages: number | null): string | null {
  if (pages == null || pages <= 0) return null;
  return pages === 1 ? "1 page" : `${pages} pages`;
}
