import { useMemo, useState } from "react";
import { formatMoney, todayIso } from "../shared/invoiceMath.ts";
import { clientSummary, monthlySummary, reportYears, yearMonths } from "../shared/reports.ts";
import type { AppContext } from "./ui.tsx";

export function ReportsScreen({ app }: { app: AppContext }) {
  const { data } = app;
  const today = todayIso();
  const years = useMemo(() => reportYears(data, today), [data, today]);
  const [year, setYear] = useState(years[0]);
  const months = useMemo(() => monthlySummary(data, yearMonths(year)), [data, year]);
  const clients = useMemo(() => clientSummary(data, year), [data, year]);
  const sum = <T,>(rows: T[], pick: (row: T) => number) => rows.reduce((total, row) => total + pick(row), 0);

  return (
    <>
      <header className="page-header">
        <h1>Reports</h1>
        <div className="actions">
          <select aria-label="Year" value={year} onChange={(event) => setYear(event.target.value)}>
            {years.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
      </header>

      <section className="card flush">
        <div className="card-head">
          <div>
            <h2>By month, {year}</h2>
            <p className="muted">
              Invoiced counts by invoice date. Collected counts by the date payment was received. Drafts and voided
              invoices are left out.
            </p>
          </div>
        </div>
        <table className="list plain" data-testid="report-months">
          <thead>
            <tr>
              <th>Month</th>
              <th className="num">Invoices</th>
              <th className="num">Invoiced</th>
              <th className="num">Collected</th>
            </tr>
          </thead>
          <tbody>
            {months.map((month) => (
              <tr key={month.month} className={month.count === 0 && month.collectedCents === 0 ? "quiet" : ""}>
                <td>{month.label}</td>
                <td className="num">{month.count}</td>
                <td className="num">{formatMoney(month.invoicedCents)}</td>
                <td className="num">{formatMoney(month.collectedCents)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>Total</td>
              <td className="num">{sum(months, (row) => row.count)}</td>
              <td className="num">{formatMoney(sum(months, (row) => row.invoicedCents))}</td>
              <td className="num">{formatMoney(sum(months, (row) => row.collectedCents))}</td>
            </tr>
          </tfoot>
        </table>
      </section>

      <section className="card flush">
        <div className="card-head">
          <div>
            <h2>By client, invoices dated in {year}</h2>
            <p className="muted">Paid and outstanding show where those invoices stand today.</p>
          </div>
        </div>
        {clients.length === 0 ? (
          <p className="muted pad">No finalized invoices dated in {year}.</p>
        ) : (
          <table className="list plain" data-testid="report-clients">
            <thead>
              <tr>
                <th>Client</th>
                <th className="num">Invoices</th>
                <th className="num">Invoiced</th>
                <th className="num">Paid</th>
                <th className="num">Outstanding</th>
              </tr>
            </thead>
            <tbody>
              {clients.map((client) => (
                <tr key={client.client}>
                  <td>{client.client}</td>
                  <td className="num">{client.count}</td>
                  <td className="num">{formatMoney(client.invoicedCents)}</td>
                  <td className="num">{formatMoney(client.paidCents)}</td>
                  <td className="num">{formatMoney(client.outstandingCents)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td className="num">{sum(clients, (row) => row.count)}</td>
                <td className="num">{formatMoney(sum(clients, (row) => row.invoicedCents))}</td>
                <td className="num">{formatMoney(sum(clients, (row) => row.paidCents))}</td>
                <td className="num">{formatMoney(sum(clients, (row) => row.outstandingCents))}</td>
              </tr>
            </tfoot>
          </table>
        )}
      </section>
    </>
  );
}
