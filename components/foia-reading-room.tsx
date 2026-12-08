import type { FoiaRecordDocument } from "@/lib/foia-read";

export function FoiaReadingRoom({ documents }: { documents: FoiaRecordDocument[] }) {
  if (documents.length === 0) return null;
  return (
    <section className="documents" aria-labelledby="foia-docs">
      <h2 id="foia-docs">More from PHMSA&apos;s FOIA Electronic Reading Room</h2>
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
              <a href={document.pageUrl} target="_blank" rel="noopener noreferrer">
                {document.title} ↗
              </a>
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
      <p className="note">Source: {documents[0]?.source}</p>
    </section>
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
