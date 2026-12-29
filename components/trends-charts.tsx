"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { formatCompactMoney, formatMoney, formatNumber } from "@/lib/format";
import { moneyAxis } from "@/lib/money-axis";
import type { CompanyPenalty, DamageYear, NamedAmount, NamedCount, TrendsSnapshot, YearAmount, YearStack } from "@/lib/trends";

const COLORS = ["#13241c", "#1d3a2c", "#7a3016", "#123f48", "#6d5428", "#8a8478", "#4d6b5a", "#a15c38"];

const COMPANY_CHART = {
  families: {
    title: "Companies and operators by proposed civil penalty",
    note: "Company rows combine operators sharing PHMSA safety programs. An operator with one OpID is listed on its own. Assessed amounts are shown beside the proposed total.",
    column: "Company or operator",
    caption: "Top companies and operators by proposed civil penalty, with assessed amounts",
  },
  members: {
    title: "Operators by proposed civil penalty",
    note: "Operators sharing PHMSA safety programs. Assessed amounts are shown beside the proposed total.",
    column: "Operator",
    caption: "Operators in this company by proposed civil penalty, with assessed amounts",
  },
  operator: {
    title: "Proposed civil penalty",
    note: "Assessed amount for this operator. Department of Justice settlements are not included.",
    column: "Operator",
    caption: "Proposed and assessed civil penalty for this operator",
  },
} as const;

export function TrendsCharts({
  data,
  causeLabel,
  filtered = false,
}: {
  data: TrendsSnapshot;
  causeLabel?: string | null;
  filtered?: boolean;
}) {
  const company = COMPANY_CHART[data.companyChart] ?? COMPANY_CHART.families;
  const incidentEmpty = filtered && data.incidentFilings === 0;
  const enforcementEmpty = filtered && data.enforcementFilings === 0;
  const incidentNote = incidentEmpty
    ? causeLabel
      ? "No incident filings match this cause."
      : "No incident filings match this selection."
    : null;
  const costNote =
    "PHMSA's total estimated cost from incident and accident reports, including property damage, gas released, emergency response, environmental, and other costs. Not every incident reports a cost.";
  return (
    <div className="trend-stack">
      {causeLabel ? (
        <p className="note">
          Cause filters the incident charts only: reported total cost, filings by year, filings by cause, and reported total
          cost by cause. Enforcement charts use the other filters. Civil penalties and reported total cost are separate totals.
        </p>
      ) : null}

      <ChartCard
        id="penalties"
        title="Civil penalties by year"
        note="The percentage compares assessed penalties with all proposed penalties, including open cases that have no assessment yet. Department of Justice settlements are not included."
      >
        {enforcementEmpty || (filtered && data.penalties.length === 0) ? (
          <p className="note">No enforcement filings match this selection.</p>
        ) : (
          <>
            <GroupedMoneyBars rows={data.penalties} />
            <MoneyTable rows={data.penalties} />
          </>
        )}
      </ChartCard>

      <ChartCard id="property-damage" title="Reported total cost by year (incident reports)" note={costNote}>
        {incidentNote || (filtered && data.propertyDamage.length === 0) ? (
          <p className="note">{incidentNote ?? "No incident filings with a reported total cost match this selection."}</p>
        ) : (
          <>
            <DamageBars rows={data.propertyDamage} />
            <DamageTable rows={data.propertyDamage} />
          </>
        )}
      </ChartCard>

      <ChartCard id="cases" title="Enforcement cases by year">
        {enforcementEmpty || (filtered && data.enforcement.rows.length === 0) ? (
          <p className="note">No enforcement filings match this selection.</p>
        ) : (
          <>
            <StackedBars keys={data.enforcement.keys} rows={data.enforcement.rows} />
            <StackTable keys={data.enforcement.keys} rows={data.enforcement.rows} />
          </>
        )}
      </ChartCard>

      <ChartCard id="sections" title="Most-cited 49 CFR sections">
        {enforcementEmpty || (filtered && data.sections.length === 0) ? (
          <p className="note">No cited sections match this selection.</p>
        ) : (
          <>
            <HorizontalBars rows={data.sections} />
            <SectionTable rows={data.sections} />
          </>
        )}
      </ChartCard>

      <ChartCard id="incidents" title="Incident and accident filings by year">
        {incidentNote || (filtered && data.incidents.rows.length === 0) ? (
          <p className="note">{incidentNote ?? "No incident filings match this selection."}</p>
        ) : (
          <>
            <StackedBars keys={data.incidents.keys} rows={data.incidents.rows} />
            <StackTable keys={data.incidents.keys} rows={data.incidents.rows} />
          </>
        )}
      </ChartCard>

      <ChartCard id="companies" title={company.title} note={company.note}>
        {filtered && data.companies.length === 0 ? (
          <p className="note">No proposed civil penalties match this selection.</p>
        ) : (
          <>
            <CompanyBars rows={data.companies} />
            <table className="trend-table">
              <caption className="sr-only">{company.caption}</caption>
              <thead>
                <tr>
                  <th>{company.column}</th>
                  <th>Proposed</th>
                  <th>Assessed</th>
                </tr>
              </thead>
              <tbody>
                {data.companies.map((row) => (
                  <tr key={row.slug}>
                    <td>
                      <Link href={row.href}>{row.name}</Link>
                    </td>
                    <td>{formatMoney(row.proposed)}</td>
                    <td>{formatMoney(row.assessed)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </ChartCard>

      {incidentNote ? (
        <ChartCard id="causes" title="Incident filings by cause">
          <p className="note">{incidentNote}</p>
        </ChartCard>
      ) : data.causes ? (
        <ChartCard id="causes" title="Incident filings by cause">
          <HorizontalBars rows={data.causes} />
          <CountTable rows={data.causes} label="Cause" renderLabel={(row) => row.label} />
        </ChartCard>
      ) : null}

      {incidentNote ? (
        <ChartCard id="cause-costs" title="Reported total cost by cause" note={costNote}>
          <p className="note">{incidentNote}</p>
        </ChartCard>
      ) : data.causeCosts ? (
        <ChartCard id="cause-costs" title="Reported total cost by cause" note={costNote}>
          <HorizontalMoneyBars rows={data.causeCosts} />
          <CostTable rows={data.causeCosts} />
        </ChartCard>
      ) : null}
    </div>
  );
}

function ChartCard({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section className="trend-card" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {note ? <p className="note">{note}</p> : null}
      {children}
    </section>
  );
}

function GroupedMoneyBars({ rows }: { rows: YearAmount[] }) {
  const max = Math.max(1, ...rows.flatMap((row) => [row.proposed, row.assessed]));
  const width = Math.max(640, rows.length * 36);
  const height = 240;
  const pad = { top: 12, right: 8, bottom: 28, left: 52 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const slot = innerW / Math.max(1, rows.length);
  return (
    <div className="trend-scroll">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby="penalties" className="trend-svg" style={{ minWidth: width }}>
        <title>Proposed and assessed civil penalties by year</title>
        {[0, 0.5, 1].map((step) => {
          const y = pad.top + innerH * (1 - step);
          return (
            <g key={step}>
              <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke="#d9d0c3" />
              <text x={pad.left - 6} y={y + 4} textAnchor="end" className="trend-axis">
                {formatCompactMoney(max * step)}
              </text>
            </g>
          );
        })}
        {rows.map((row, index) => {
          const x = pad.left + index * slot;
          const proposedH = (row.proposed / max) * innerH;
          const assessedH = (row.assessed / max) * innerH;
          return (
            <g key={row.year}>
              <rect x={x + 4} y={pad.top + innerH - proposedH} width={slot * 0.38} height={proposedH} fill="#7a3016">
                <title>{`${row.year} proposed ${formatMoney(row.proposed)}`}</title>
              </rect>
              <rect x={x + slot * 0.46} y={pad.top + innerH - assessedH} width={slot * 0.38} height={assessedH} fill="#123f48">
                <title>{`${row.year} assessed ${formatMoney(row.assessed)}`}</title>
              </rect>
              <text x={x + slot / 2} y={height - 8} textAnchor="middle" className="trend-axis">
                {row.year}
              </text>
            </g>
          );
        })}
      </svg>
      <Legend items={[{ label: "Proposed", color: "#7a3016" }, { label: "Assessed", color: "#123f48" }]} />
    </div>
  );
}

function DamageBars({ rows }: { rows: DamageYear[] }) {
  const max = Math.max(1, ...rows.map((row) => row.amount));
  const width = Math.max(640, rows.length * 28);
  const height = 240;
  const pad = { top: 12, right: 8, bottom: 28, left: 52 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const slot = innerW / Math.max(1, rows.length);
  return (
    <div className="trend-scroll">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby="property-damage" className="trend-svg" style={{ minWidth: width }}>
        <title>Reported total cost by incident year</title>
        {[0, 0.5, 1].map((step) => {
          const y = pad.top + innerH * (1 - step);
          return (
            <g key={step}>
              <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke="#d9d0c3" />
              <text x={pad.left - 6} y={y + 4} textAnchor="end" className="trend-axis">
                {formatCompactMoney(max * step)}
              </text>
            </g>
          );
        })}
        {rows.map((row, index) => {
          const x = pad.left + index * slot;
          const barH = (row.amount / max) * innerH;
          const barW = Math.max(4, slot - 8);
          return (
            <g key={row.year}>
              <rect x={x + 4} y={pad.top + innerH - barH} width={barW} height={barH} fill="#13241c">
                <title>{`${row.year} reported total cost ${formatMoney(row.amount)} across ${row.incidents} incidents`}</title>
              </rect>
              <text x={x + slot / 2} y={height - 8} textAnchor="middle" className="trend-axis">
                {String(row.year).slice(2)}
              </text>
            </g>
          );
        })}
      </svg>
      <Legend items={[{ label: "Reported total cost", color: "#13241c" }]} />
    </div>
  );
}

function StackedBars({ keys, rows }: { keys: string[]; rows: YearStack[] }) {
  const totals = rows.map((row) => row.counts.reduce((sum, count) => sum + count, 0));
  const max = Math.max(1, ...totals);
  const width = Math.max(640, rows.length * 28);
  const height = 240;
  const pad = { top: 12, right: 8, bottom: 28, left: 36 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const slot = innerW / Math.max(1, rows.length);
  return (
    <div className="trend-scroll">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" className="trend-svg" style={{ minWidth: width }}>
        <title>Counts by year</title>
        {rows.map((row, index) => {
          let y = pad.top + innerH;
          const x = pad.left + index * slot + 3;
          const barW = Math.max(4, slot - 6);
          return (
            <g key={row.year}>
              {row.counts.map((count, keyIndex) => {
                const h = (count / max) * innerH;
                y -= h;
                return <rect key={keys[keyIndex]} x={x} y={y} width={barW} height={h} fill={COLORS[keyIndex % COLORS.length]} />;
              })}
              <text x={x + barW / 2} y={height - 8} textAnchor="middle" className="trend-axis">
                {String(row.year).slice(2)}
              </text>
            </g>
          );
        })}
      </svg>
      <Legend items={keys.map((label, index) => ({ label, color: COLORS[index % COLORS.length] }))} />
    </div>
  );
}

function HorizontalBars({ rows }: { rows: NamedCount[] }) {
  return (
    <LabeledBars
      rows={rows.map((row) => ({ label: row.label, value: row.count }))}
      formatValue={formatNumber}
      title="Counts"
    />
  );
}

function HorizontalMoneyBars({ rows }: { rows: NamedAmount[] }) {
  return (
    <LabeledBars
      rows={rows.map((row) => ({ label: row.label, value: row.amount }))}
      formatValue={formatCompactMoney}
      title="Reported total cost by cause"
      describe={(row) => `${row.label} reported total cost ${formatMoney(row.value)}`}
    />
  );
}

function LabeledBars({
  rows,
  formatValue,
  title,
  describe,
}: {
  rows: { label: string; value: number }[];
  formatValue: (value: number) => string;
  title: string;
  describe?: (row: { label: string; value: number }) => string;
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  const rowH = 22;
  const height = Math.max(48, rows.length * rowH + 8);
  return (
    <svg viewBox={`0 0 640 ${height}`} role="img" className="trend-svg">
      <title>{title}</title>
      {rows.map((row, index) => {
        const y = 6 + index * rowH;
        const w = (row.value / max) * 280;
        return (
          <g key={row.label}>
            <text x="228" y={y + 14} textAnchor="end" className="trend-axis">
              {row.label}
            </text>
            <rect x="236" y={y + 2} width={w} height="14" fill="#13241c">
              {describe ? <title>{describe(row)}</title> : null}
            </rect>
            <text x={244 + w} y={y + 14} className="trend-axis">
              {formatValue(row.value)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function CompanyBars({ rows }: { rows: CompanyPenalty[] }) {
  const dataMax = Math.max(1, ...rows.flatMap((row) => [row.proposed, row.assessed]));
  const plotX = 218;
  const plotW = 300;
  const axis = moneyAxis(dataMax, plotW);
  const rowH = 28;
  const plotTop = 4;
  const plotBottom = plotTop + Math.max(1, rows.length) * rowH;
  const axisY = plotBottom + 2;
  const height = Math.max(48, axisY + 20);
  return (
    <div>
      <svg viewBox={`0 0 640 ${height}`} role="img" className="trend-svg">
        <title>Proposed and assessed civil penalties by company or operator</title>
        {axis.ticks.map((tick) => {
          const x = plotX + tick.fraction * plotW;
          return (
            <line
              key={`grid-${tick.value}`}
              x1={x}
              x2={x}
              y1={plotTop}
              y2={plotBottom}
              stroke="#d9d0c3"
              strokeWidth="1"
            />
          );
        })}
        {rows.map((row, index) => {
          const y = plotTop + index * rowH;
          return (
            <g key={row.slug}>
              <text x="210" y={y + 16} textAnchor="end" className="trend-axis">
                {row.name.length > 28 ? `${row.name.slice(0, 26)}…` : row.name}
              </text>
              <rect x={plotX} y={y + 2} width={(row.proposed / axis.max) * plotW} height="8" fill="#7a3016">
                <title>{`${row.name} proposed ${formatMoney(row.proposed)}`}</title>
              </rect>
              <rect x={plotX} y={y + 12} width={(row.assessed / axis.max) * plotW} height="8" fill="#123f48">
                <title>{`${row.name} assessed ${formatMoney(row.assessed)}`}</title>
              </rect>
            </g>
          );
        })}
        <line x1={plotX} x2={plotX + plotW} y1={axisY} y2={axisY} stroke="#b7ad9e" strokeWidth="1" />
        {axis.ticks.map((tick, index) => {
          const x = plotX + tick.fraction * plotW;
          const anchor = index === 0 ? "start" : index === axis.ticks.length - 1 ? "end" : "middle";
          return (
            <g key={`tick-${tick.value}`}>
              <line x1={x} x2={x} y1={axisY} y2={axisY + 4} stroke="#b7ad9e" strokeWidth="1" />
              <text x={x} y={axisY + 15} textAnchor={anchor} className="trend-axis">
                {tick.label}
              </text>
            </g>
          );
        })}
      </svg>
      <Legend items={[{ label: "Proposed", color: "#7a3016" }, { label: "Assessed", color: "#123f48" }]} />
    </div>
  );
}

function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="trend-legend">
      {items.map((item) => (
        <li key={item.label}>
          <span className="trend-swatch" style={{ background: item.color }} aria-hidden="true" />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

function DamageTable({ rows }: { rows: DamageYear[] }) {
  return (
    <table className="trend-table">
      <caption className="sr-only">Reported total cost by incident year</caption>
      <thead>
        <tr>
          <th>Year</th>
          <th>Reported total cost</th>
          <th>Incidents reporting a cost</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.year}>
            <td>{row.year}</td>
            <td>{formatMoney(row.amount)}</td>
            <td>{formatNumber(row.incidents)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function MoneyTable({ rows }: { rows: YearAmount[] }) {
  return (
    <table className="trend-table">
      <caption className="sr-only">Proposed and assessed civil penalties by year</caption>
      <thead>
        <tr>
          <th>Year</th>
          <th>Proposed</th>
          <th>Assessed</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.year}>
            <td>{row.year}</td>
            <td>{formatMoney(row.proposed)}</td>
            <td>{formatMoney(row.assessed)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function StackTable({ keys, rows }: { keys: string[]; rows: YearStack[] }) {
  return (
    <div className="table-scroll">
      <table className="trend-table">
        <caption className="sr-only">Counts by year</caption>
        <thead>
          <tr>
            <th>Year</th>
            {keys.map((key) => (
              <th key={key}>{key}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.year}>
              <td>{row.year}</td>
              {row.counts.map((count, index) => (
                <td key={keys[index]}>{formatNumber(count)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SectionTable({ rows }: { rows: NamedCount[] }) {
  return (
    <table className="trend-table">
      <caption className="sr-only">Most-cited 49 CFR sections</caption>
      <thead>
        <tr>
          <th>Section</th>
          <th className="trend-summary">Summary</th>
          <th>Cases</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label}>
            <td>
              {row.href ? (
                <Link href={row.href}>§{row.label}</Link>
              ) : (
                `§${row.label}`
              )}
            </td>
            <td className="trend-summary">{row.summary ? row.summary : "—"}</td>
            <td>{formatNumber(row.count)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function CostTable({ rows }: { rows: NamedAmount[] }) {
  return (
    <table className="trend-table">
      <caption className="sr-only">Reported total cost by cause</caption>
      <thead>
        <tr>
          <th>Cause</th>
          <th>Reported total cost</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label}>
            <td>{row.label}</td>
            <td>{formatMoney(row.amount)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function CountTable({
  rows,
  label,
  renderLabel,
}: {
  rows: NamedCount[];
  label: string;
  renderLabel: (row: NamedCount) => ReactNode;
}) {
  return (
    <table className="trend-table">
      <caption className="sr-only">{label} counts</caption>
      <thead>
        <tr>
          <th>{label}</th>
          <th>Count</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label}>
            <td>{renderLabel(row)}</td>
            <td>{formatNumber(row.count)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
