import { useState } from "react";
import { formatDate, formatMoney, todayIso } from "../shared/invoiceMath.ts";
import { dashboard } from "../shared/reports.ts";
import { clientName, invoiceTotalCents, printDetails, sortedInvoices, statusLabel } from "../shared/store.ts";
import type { AppContext } from "./ui.tsx";

export function InvoicesScreen({ app }: { app: AppContext }) {
  const { data, go } = app;
  const today = todayIso();
  const [statusFilter, setStatusFilter] = useState("");
  const [clientFilter, setClientFilter] = useState("");
  const all = sortedInvoices(data);
  const clientNames = [...new Set(all.map((invoice) => clientName(data, invoice)).filter(Boolean))].sort();
  const invoices = all.filter(
    (invoice) =>
      (statusFilter === "" || statusLabel(invoice, today) === statusFilter) &&
      (clientFilter === "" || clientName(data, invoice) === clientFilter),
  );
  const totals = dashboard(data, today);
  const needsSetup = data.settings.businessName === "";

  const startFromTemplate = (templateId: string) => {
    const template = data.templates.find((entry) => entry.id === templateId);
    if (!template) return;
    go({
      name: "invoice",
      id: null,
      nonce: Date.now(),
      seed: {
        clientId: template.clientId,
        netDays: template.netDays ?? undefined,
        lines: template.lines,
        notes: template.notes,
      },
    });
  };

  return (
    <>
      <header className="page-header">
        <h1>Invoices</h1>
        <div className="actions">
          {data.templates.length > 0 && (
            <select aria-label="New from template" value="" onChange={(event) => startFromTemplate(event.target.value)}>
              <option value="">New from template...</option>
              {data.templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name}
                </option>
              ))}
            </select>
          )}
          <button className="primary" onClick={() => go({ name: "invoice", id: null, nonce: Date.now() })}>
            New invoice
          </button>
        </div>
      </header>

      {needsSetup && (
        <div className="notice warning">
          <span>Add your business name and address before your first invoice.</span>
          <button className="link" onClick={() => go({ name: "settings" })}>
            Open Settings
          </button>
        </div>
      )}

      {all.length > 0 && (
        <div className="filters">
          <select aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="">All statuses</option>
            {["Draft", "Finalized", "Sent", "Overdue", "Paid", "Void"].map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
          <select aria-label="Filter by client" value={clientFilter} onChange={(event) => setClientFilter(event.target.value)}>
            <option value="">All clients</option>
            {clientNames.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <span className="muted">
            Outstanding: <strong className="strong">{formatMoney(totals.outstandingCents)}</strong>
            {totals.overdueCents > 0 && <> , of which {formatMoney(totals.overdueCents)} is overdue</>}
          </span>
        </div>
      )}

      {all.length === 0 ? (
        <section className="card empty">
          <h2>No invoices yet</h2>
          <p>Add a client, then create your first invoice.</p>
        </section>
      ) : invoices.length === 0 ? (
        <section className="card empty">
          <p>No invoices match these filters.</p>
        </section>
      ) : (
        <section className="card flush">
          <table className="list" data-testid="invoice-list">
            <thead>
              <tr>
                <th>Number</th>
                <th>Client</th>
                <th>Invoice date</th>
                <th>Due</th>
                <th className="num">Total</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((invoice) => {
                const status = statusLabel(invoice, today);
                return (
                  <tr key={invoice.id} onClick={() => go({ name: "invoice", id: invoice.id })}>
                    <td>
                      <button className="link strong" onClick={() => go({ name: "invoice", id: invoice.id })}>
                        {invoice.number ?? "Draft"}
                      </button>
                    </td>
                    <td>{clientName(data, invoice) || <span className="muted">No client yet</span>}</td>
                    <td>{formatDate(invoice.invoiceDate)}</td>
                    <td>{formatDate(printDetails(data, invoice).dueDate)}</td>
                    <td className="num">{formatMoney(invoiceTotalCents(invoice))}</td>
                    <td>
                      <span className={`pill ${status.toLowerCase()}`}>{status}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
