import { useMemo, useState } from "react";
import { formatDate, formatMoney, todayIso } from "../shared/invoiceMath.ts";
import { dashboard, type MonthSummary } from "../shared/reports.ts";
import type { AppContext } from "./ui.tsx";

// Chart colors: two fixed series colors, checked for contrast and for
// colorblind separation. Text always uses the normal text colors.
const SERIES = [
  { key: "invoicedCents", label: "Invoiced", color: "#257de0" },
  { key: "collectedCents", label: "Collected", color: "#f47230" },
] as const;

export function DashboardScreen({ app }: { app: AppContext }) {
  const { data, go } = app;
  const today = todayIso();
  const numbers = useMemo(() => dashboard(data, today), [data, today]);
  const hasActivity = numbers.months.some((month) => month.invoicedCents > 0 || month.collectedCents > 0);

  return (
    <>
      <header className="page-header">
        <h1>Dashboard</h1>
        <div className="actions">
          <button className="primary" onClick={() => go({ name: "invoice", id: null, nonce: Date.now() })}>
            New invoice
          </button>
        </div>
      </header>

      <div className="tiles">
        <Tile id="outstanding" label="Outstanding" value={numbers.outstandingCents} note={countNote(numbers.openCount, "open invoice")} />
        <Tile
          id="overdue"
          label="Overdue"
          value={numbers.overdueCents}
          note={numbers.overdueCount === 0 ? "Nothing is past due" : `${countNote(numbers.overdueCount, "invoice")} past due`}
          flag={numbers.overdueCount > 0 ? "Needs attention" : undefined}
        />
        <Tile id="invoiced" label="Invoiced this month" value={numbers.invoicedThisMonthCents} note={numbers.months[11].label} />
        <Tile id="collected" label="Collected this month" value={numbers.collectedThisMonthCents} note={numbers.months[11].label} />
      </div>

      <section className="card">
        <div className="chart-head">
          <div>
            <h2>Invoiced and collected, last 12 months</h2>
            <p className="muted small">Invoiced counts by invoice date. Collected counts by the date payment was received.</p>
          </div>
          <div className="legend">
            {SERIES.map((series) => (
              <span key={series.key}>
                <i style={{ background: series.color }} />
                {series.label}
              </span>
            ))}
          </div>
        </div>
        {hasActivity ? (
          <MonthChart months={numbers.months} />
        ) : (
          <p className="muted chart-empty">Nothing to chart yet. Finalized invoices show up here.</p>
        )}
        <button className="link" onClick={() => go({ name: "reports" })}>
          See these numbers as a table in Reports
        </button>
      </section>

      <section className="card flush">
        <div className="card-head">
          <div>
            <h2>Waiting to be paid</h2>
            <p className="muted">Finalized invoices with no paid date, the earliest due first.</p>
          </div>
        </div>
        {numbers.open.length === 0 ? (
          <p className="muted pad">Nothing is waiting on payment.</p>
        ) : (
          <table className="list" data-testid="open-list">
            <thead>
              <tr>
                <th>Number</th>
                <th>Client</th>
                <th>Due</th>
                <th className="num">Total</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {numbers.open.map((invoice) => (
                <tr key={invoice.id} onClick={() => go({ name: "invoice", id: invoice.id })}>
                  <td>
                    <button className="link strong" onClick={() => go({ name: "invoice", id: invoice.id })}>
                      {invoice.number}
                    </button>
                  </td>
                  <td>{invoice.client}</td>
                  <td>{formatDate(invoice.dueDate)}</td>
                  <td className="num">{formatMoney(invoice.totalCents)}</td>
                  <td>
                    <span className={`pill ${invoice.status.toLowerCase()}`}>{invoice.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

const countNote = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

function Tile(props: { id: string; label: string; value: number; note: string; flag?: string }) {
  return (
    <div className="tile">
      <div className="tile-label">{props.label}</div>
      <div className="tile-value" data-testid={`stat-${props.id}`}>
        {formatMoney(props.value)}
      </div>
      <div className="tile-note">
        {props.flag && <span className="pill overdue">{props.flag}</span>} {props.note}
      </div>
    </div>
  );
}

const TICKS = 5;

/** A round step so that five steps cover the largest value and every axis label is a clean number. */
function niceStep(cents: number): number {
  const dollars = Math.max(cents / 100 / TICKS, 1);
  const magnitude = 10 ** Math.floor(Math.log10(dollars));
  const multiple = [1, 2, 2.5, 5, 10].find((candidate) => candidate * magnitude >= dollars) ?? 10;
  return multiple * magnitude * 100;
}

const compactMoney = (cents: number) => {
  const dollars = cents / 100;
  if (dollars >= 1_000_000) return `$${+(dollars / 1_000_000).toFixed(1)}M`;
  if (dollars >= 1_000) return `$${+(dollars / 1_000).toFixed(1)}K`;
  return `$${Math.round(dollars)}`;
};

function MonthChart({ months }: { months: MonthSummary[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const width = 760;
  const height = 250;
  const plot = { left: 54, right: 8, top: 10, bottom: 30 };
  const plotWidth = width - plot.left - plot.right;
  const plotHeight = height - plot.top - plot.bottom;
  const step = niceStep(Math.max(...months.flatMap((month) => [month.invoicedCents, month.collectedCents])));
  const top = step * TICKS;
  const band = plotWidth / months.length;
  const barWidth = 14;
  const gap = 2;
  const y = (cents: number) => plot.top + plotHeight - (cents / top) * plotHeight;
  const baseline = plot.top + plotHeight;

  /** A bar with a rounded top and a square foot on the baseline. */
  const bar = (x: number, cents: number) => {
    const barHeight = baseline - y(cents);
    if (barHeight <= 0) return "";
    const r = Math.min(4, barHeight, barWidth / 2);
    const t = baseline - barHeight;
    return `M${x},${baseline} V${t + r} Q${x},${t} ${x + r},${t} H${x + barWidth - r} Q${x + barWidth},${t} ${x + barWidth},${t + r} V${baseline} Z`;
  };

  const hovered = hover === null ? null : months[hover];
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Bar chart of invoiced and collected amounts for the last 12 months">
        {Array.from({ length: TICKS + 1 }, (_, index) => step * index).map((value) => (
          <g key={value}>
            <line x1={plot.left} x2={width - plot.right} y1={y(value)} y2={y(value)} className={value === 0 ? "axis" : "grid"} />
            <text x={plot.left - 8} y={y(value) + 4} textAnchor="end" className="tick">
              {compactMoney(value)}
            </text>
          </g>
        ))}
        {months.map((month, index) => {
          const x0 = plot.left + band * index + (band - (barWidth * 2 + gap)) / 2;
          return (
            <g key={month.month}>
              {hover === index && <rect x={plot.left + band * index} y={plot.top} width={band} height={plotHeight} className="hover-band" />}
              <path d={bar(x0, month.invoicedCents)} fill={SERIES[0].color} />
              <path d={bar(x0 + barWidth + gap, month.collectedCents)} fill={SERIES[1].color} />
              <text x={plot.left + band * (index + 0.5)} y={height - 10} textAnchor="middle" className="tick">
                {month.label.slice(0, 3)}
                {month.month.endsWith("-01") || index === 0 ? ` ${month.month.slice(2, 4)}` : ""}
              </text>
              {/* The whole column is the hover and focus target, not just the thin bars. */}
              <rect
                x={plot.left + band * index}
                y={plot.top}
                width={band}
                height={plotHeight + plot.bottom}
                fill="transparent"
                tabIndex={0}
                aria-label={`${month.label}: invoiced ${formatMoney(month.invoicedCents)}, collected ${formatMoney(month.collectedCents)}`}
                onMouseEnter={() => setHover(index)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(index)}
                onBlur={() => setHover(null)}
              />
            </g>
          );
        })}
      </svg>
      {hovered && hover !== null && (
        // The tooltip sits beside the hovered month, on whichever side has room,
        // so it never covers the bars it describes or runs off the edge.
        <div
          className="tooltip"
          style={
            hover >= months.length / 2
              ? { right: `${100 - ((plot.left + band * hover - 6) / width) * 100}%` }
              : { left: `${((plot.left + band * (hover + 1) + 6) / width) * 100}%` }
          }
        >
          <strong>{hovered.label}</strong>
          {SERIES.map((series) => (
            <div key={series.key}>
              <i style={{ background: series.color }} />
              {series.label} <span>{formatMoney(hovered[series.key])}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
