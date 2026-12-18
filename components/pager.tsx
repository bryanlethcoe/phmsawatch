import Link from "next/link";
import { formatNumber } from "@/lib/format";

export function Pager({
  page,
  pageSize,
  total,
  hrefFor,
  onPage,
  label = "Pagination",
  statusId,
}: {
  page: number;
  pageSize: number;
  total: number;
  /** Link target for a full navigation. Omit when `onPage` turns the page in place. */
  hrefFor?: (page: number) => string;
  /** Client-side page change. Keeps the surrounding filters from reloading. */
  onPage?: (page: number) => void;
  label?: string;
  statusId?: string;
}) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safe = total === 0 ? 1 : Math.min(Math.max(page, 1), pageCount);
  const from = total === 0 ? 0 : (safe - 1) * pageSize + 1;
  const to = total === 0 ? 0 : Math.min(safe * pageSize, total);

  return (
    <nav className="pager" aria-label={label}>
      <p id={statusId} className="pager-status" aria-live={statusId ? "polite" : undefined}>
        Showing {formatNumber(from)}–{formatNumber(to)} of {formatNumber(total)}
      </p>
      <div className="pager-actions">
        <PagerLink enabled={safe > 1} href={hrefFor?.(safe - 1)} onPage={onPage ? () => onPage(safe - 1) : undefined}>
          Previous
        </PagerLink>
        <PagerLink enabled={safe < pageCount && total > 0} href={hrefFor?.(safe + 1)} onPage={onPage ? () => onPage(safe + 1) : undefined}>
          Next
        </PagerLink>
      </div>
    </nav>
  );
}

export function DualPager({
  page,
  pageSize,
  enforcementTotal,
  incidentTotal,
  hrefFor,
}: {
  page: number;
  pageSize: number;
  enforcementTotal: number;
  incidentTotal: number;
  hrefFor: (page: number) => string;
}) {
  const pageCount = Math.max(1, Math.ceil(enforcementTotal / pageSize), Math.ceil(incidentTotal / pageSize));
  const safe = Math.min(Math.max(page, 1), pageCount);
  const enforcement = visibleRange(enforcementTotal, pageSize, safe);
  const incidents = visibleRange(incidentTotal, pageSize, safe);

  return (
    <nav className="pager" aria-label="Pagination">
      <p className="pager-status">
        Showing {formatNumber(enforcement.from)}–{formatNumber(enforcement.to)} of {formatNumber(enforcementTotal)} enforcement
        {" · "}
        {formatNumber(incidents.from)}–{formatNumber(incidents.to)} of {formatNumber(incidentTotal)} incidents
      </p>
      <div className="pager-actions">
        <PagerLink enabled={safe > 1} href={hrefFor(safe - 1)}>
          Previous
        </PagerLink>
        <PagerLink enabled={safe < pageCount && enforcementTotal + incidentTotal > 0} href={hrefFor(safe + 1)}>
          Next
        </PagerLink>
      </div>
    </nav>
  );
}

function visibleRange(total: number, pageSize: number, page: number): { from: number; to: number } {
  if (total === 0) return { from: 0, to: 0 };
  const pageCount = Math.ceil(total / pageSize);
  if (page > pageCount) return { from: 0, to: 0 };
  return { from: (page - 1) * pageSize + 1, to: Math.min(page * pageSize, total) };
}

function PagerLink({
  enabled,
  href,
  onPage,
  children,
}: {
  enabled: boolean;
  href?: string;
  onPage?: () => void;
  children: string;
}) {
  if (!enabled) {
    return (
      <span className="button button-secondary is-disabled" aria-disabled="true">
        {children}
      </span>
    );
  }
  if (onPage) {
    return (
      <button className="button button-secondary" type="button" onClick={onPage}>
        {children}
      </button>
    );
  }
  return (
    <Link className="button button-secondary" href={href ?? "#"}>
      {children}
    </Link>
  );
}
