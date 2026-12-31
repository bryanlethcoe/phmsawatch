import Link from "next/link";
import { formatNumber } from "@/lib/format";
import {
  RESOLUTION_KIND_META,
  RESOLUTION_KINDS,
  filingsSearchHref,
  nopvOtherBreakdown,
  type ResolutionKind,
  type ResolutionSnapshot,
} from "@/lib/case-resolution";

const SHARE_COLORS = ["#13241c", "#1d3a2c", "#7a3016", "#123f48", "#6d5428", "#8a8478", "#4d6b5a"];

export function CaseResolutionSection({
  snapshots,
  selected,
  hrefForKind,
  sourceNote,
}: {
  snapshots: ResolutionSnapshot[];
  selected: ResolutionKind;
  hrefForKind: (kind: ResolutionKind) => string;
  sourceNote?: string | null;
}) {
  const snapshot = snapshots.find((item) => item.kind === selected) ?? snapshots[0] ?? null;
  if (!snapshot) {
    return (
      <section className="outcome-block" aria-labelledby="case-resolutions">
        <h2 id="case-resolutions">How enforcement cases were resolved</h2>
        <p className="note">No NOPV, CAO, NOPSO, or NOA cases are in this selection.</p>
      </section>
    );
  }

  return (
    <section className="outcome-block" aria-labelledby="case-resolutions">
      <h2 id="case-resolutions">How enforcement cases were resolved</h2>
      <p className="note">
        Resolved cases are split by the stored resolution type, or by the latest order type when none is stored.
        Percentages are of resolved cases. Open cases are counted separately.
      </p>
      {sourceNote ? <p className="note">{sourceNote}</p> : null}
      <nav className="resolution-switch" aria-label="Case type">
        {RESOLUTION_KINDS.map((kind) => {
          const present = snapshots.some((item) => item.kind === kind);
          const meta = RESOLUTION_KIND_META[kind];
          if (!present) {
            return (
              <span key={kind} className="resolution-switch-empty">
                {meta.shortLabel}
              </span>
            );
          }
          return (
            <Link
              key={kind}
              href={hrefForKind(kind)}
              className={kind === snapshot.kind ? "resolution-switch-current" : undefined}
              aria-current={kind === snapshot.kind ? "page" : undefined}
            >
              {meta.shortLabel}
            </Link>
          );
        })}
      </nav>
      <CaseResolutionBody snapshot={snapshot} />
    </section>
  );
}

export function CaseResolutionBody({
  snapshot,
  showRegions = true,
}: {
  snapshot: ResolutionSnapshot;
  showRegions?: boolean;
}) {
  const incomplete = snapshot.periods.some((period) => period.incomplete);
  return (
    <div className="resolution-body">
      <h3 className="resolution-subhead">{snapshot.meta.heading}</h3>
      <dl className="metrics">
        <div>
          <dt>{snapshot.meta.shortLabel} cases</dt>
          <dd>
            {snapshot.categories[0]?.href ? (
              <Link href={filingsSearchHref({ query: snapshot.meta.searchQuery })}>{formatNumber(snapshot.total)}</Link>
            ) : (
              formatNumber(snapshot.total)
            )}
          </dd>
        </div>
        <div>
          <dt>Resolved</dt>
          <dd>
            {formatNumber(snapshot.resolved)}
            <span className="metric-qual">{formatNumber(snapshot.open)} still open</span>
          </dd>
        </div>
        {snapshot.categories.map((category) => (
          <div key={category.key}>
            <dt>{category.label}</dt>
            <dd>
              {category.href ? <Link href={category.href}>{formatNumber(category.cases)}</Link> : formatNumber(category.cases)}
              {category.percent ? <span className="metric-qual">{category.percent} of resolved</span> : null}
            </dd>
          </div>
        ))}
      </dl>
      {snapshot.kind === "nopv" && snapshot.otherDetail ? (
        <p className="note">Other resolved NOPVs: {nopvOtherBreakdown(snapshot.otherDetail)}.</p>

      ) : null}

      <h3 className="resolution-subhead">By 5-year period of case opening</h3>
      <p className="note">
        Each bar shows the share of resolved cases in that period. Open cases are listed beside the chart and are not
        included in the shares.
      </p>
      <ShareBars snapshot={snapshot} />
      <TableScrollHint />
      <div className="table-scroll">
        <table className="trend-table">
          <caption className="sr-only">{snapshot.meta.heading} resolutions by opening period</caption>
          <thead>
            <tr>
              <th>Period opened</th>
              {snapshot.meta.categories.map((category) => (
                <th key={category.key}>{category.shortLabel}</th>
              ))}
              <th>Resolved</th>
              <th>Still open</th>
            </tr>
          </thead>
          <tbody>
            {snapshot.periods.map((period) => (
              <tr key={period.id}>
                <td>
                  {period.label}
                  {period.incomplete ? <span className="note"> · incomplete</span> : null}
                </td>
                {period.counts.map((count, index) => (
                  <td key={snapshot.meta.categories[index]?.key ?? index}>{formatNumber(count)}</td>
                ))}
                <td>{formatNumber(period.resolved)}</td>
                <td>{formatNumber(period.open)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {incomplete ? (
        <p className="note">
          Recent periods are incomplete because many cases opened in those years are still open.
        </p>
      ) : null}

      {showRegions ? (
        <>
          <h3 className="resolution-subhead">By PHMSA region</h3>
          <p className="note">Region is the PHMSA office stored on the enforcement case.</p>
          <TableScrollHint />
          <div className="table-scroll">
            <table className="trend-table">
              <caption className="sr-only">{snapshot.meta.heading} resolutions by PHMSA region</caption>
              <thead>
                <tr>
                  <th>Region</th>
                  {snapshot.meta.categories.map((category) => (
                    <th key={category.key}>{category.shortLabel}</th>
                  ))}
                  <th>Resolved</th>
                  <th>Still open</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.regions.map((region) => (
                  <tr key={region.region}>
                    <td>{region.href ? <Link href={region.href}>{region.region}</Link> : region.region}</td>
                    {region.counts.map((count) => (
                      <td key={count.key}>
                        {count.href ? <Link href={count.href}>{formatNumber(count.cases)}</Link> : formatNumber(count.cases)}
                      </td>
                    ))}
                    <td>{formatNumber(region.resolved)}</td>
                    <td>
                      {region.href && region.open > 0 ? (
                        <Link href={region.href}>{formatNumber(region.open)}</Link>
                      ) : (
                        formatNumber(region.open)
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      <p className="note">{snapshot.meta.method}</p>
      {snapshot.omittedUndated > 0 ? (
        <p className="note">
          {formatNumber(snapshot.omittedUndated)}{" "}
          {snapshot.omittedUndated === 1 ? "case has" : "cases have"} no opened date and{" "}
          {snapshot.omittedUndated === 1 ? "is" : "are"} left out of the period chart.
        </p>
      ) : null}
    </div>
  );
}

export function TrendsResolutionSection({ snapshots }: { snapshots: ResolutionSnapshot[] }) {
  if (snapshots.length === 0) return null;
  return (
    <section className="trend-card" aria-labelledby="resolutions">
      <h2 id="resolutions">How enforcement cases were resolved</h2>
      <p className="note">
        Same classification as the Outcomes page, using the filters above. Cause filters incident charts only.
        Percentages are of resolved cases. Recent periods can be incomplete because many cases are still open.
      </p>
      {snapshots.map((snapshot) => (
        <div key={snapshot.kind} className="resolution-trend-block">
          <CaseResolutionBody snapshot={snapshot} showRegions={false} />
        </div>
      ))}
    </section>
  );
}

function ShareBars({ snapshot }: { snapshot: ResolutionSnapshot }) {
  const rows = snapshot.periods;
  const width = Math.max(640, rows.length * 72);
  const height = 240;
  const pad = { top: 12, right: 8, bottom: 28, left: 36 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const slot = innerW / Math.max(1, rows.length);
  const keys = snapshot.meta.categories.map((category) => category.shortLabel);
  return (
    <div className="trend-scroll">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" className="trend-svg" style={{ minWidth: width }}>
        <title>{`${snapshot.meta.heading} resolution shares by opening period`}</title>
        {[0, 0.5, 1].map((step) => {
          const y = pad.top + innerH * (1 - step);
          return (
            <g key={step}>
              <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke="#d9d0c3" />
              <text x={pad.left - 6} y={y + 4} textAnchor="end" className="trend-axis">
                {`${Math.round(step * 100)}%`}
              </text>
            </g>
          );
        })}
        {rows.map((row, index) => {
          let y = pad.top + innerH;
          const x = pad.left + index * slot + 8;
          const barW = Math.max(10, slot - 16);
          const total = row.counts.reduce((sum, count) => sum + count, 0);
          return (
            <g key={row.id}>
              {row.counts.map((count, keyIndex) => {
                const h = total > 0 ? (count / total) * innerH : 0;
                y -= h;
                return (
                  <rect
                    key={keys[keyIndex]}
                    x={x}
                    y={y}
                    width={barW}
                    height={h}
                    fill={SHARE_COLORS[keyIndex % SHARE_COLORS.length]}
                  >
                    <title>{`${row.label} ${keys[keyIndex]} ${count}`}</title>
                  </rect>
                );
              })}
              <text x={x + barW / 2} y={height - 8} textAnchor="middle" className="trend-axis">
                {row.label.replace(/20(\d{2})/g, "$1")}
              </text>
            </g>
          );
        })}
      </svg>
      <ul className="trend-legend">
        {keys.map((label, index) => (
          <li key={label}>
            <span className="trend-swatch" style={{ background: SHARE_COLORS[index % SHARE_COLORS.length] }} />
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}

function TableScrollHint() {
  return <p className="note table-scroll-hint">On a narrow screen, scroll a table sideways to see every column.</p>;
}
