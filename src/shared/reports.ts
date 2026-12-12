// The numbers behind the dashboard, the reports screen and the ledger's
// summary tab. Only finalized invoices count. Drafts and voided invoices
// never appear in any total.

import type { DataFile, Invoice } from "./model.ts";
import { statusLabel, type StatusLabel } from "./store.ts";

export interface MonthSummary {
  /** YYYY-MM */
  month: string;
  /** "Dec 2026" */
  label: string;
  /** Invoices dated in this month. */
  count: number;
  /** Total of invoices dated in this month. */
  invoicedCents: number;
  /** Total of payments received in this month, whenever the invoice was dated. */
  collectedCents: number;
}

export interface ClientSummary {
  client: string;
  count: number;
  invoicedCents: number;
  paidCents: number;
  outstandingCents: number;
}

export interface OpenInvoice {
  id: string;
  number: string;
  client: string;
  dueDate: string;
  totalCents: number;
  status: StatusLabel;
}

export interface Dashboard {
  outstandingCents: number;
  openCount: number;
  overdueCents: number;
  overdueCount: number;
  invoicedThisMonthCents: number;
  collectedThisMonthCents: number;
  months: MonthSummary[];
  open: OpenInvoice[];
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function monthLabel(month: string): string {
  return `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
}

/** Finalized invoices only. */
function counted(data: DataFile): (Invoice & { snapshot: NonNullable<Invoice["snapshot"]>; number: string })[] {
  return data.invoices.filter((invoice) => invoice.status === "finalized" && invoice.snapshot && invoice.number) as never;
}

/** The n months ending with today's month, oldest first. */
export function lastMonths(today: string, n = 12): string[] {
  let year = Number(today.slice(0, 4));
  let month = Number(today.slice(5, 7));
  const months: string[] = [];
  for (let i = 0; i < n; i++) {
    months.unshift(`${year}-${String(month).padStart(2, "0")}`);
    month -= 1;
    if (month === 0) {
      month = 12;
      year -= 1;
    }
  }
  return months;
}

export function yearMonths(year: string): string[] {
  return Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, "0")}`);
}

export function monthlySummary(data: DataFile, months: string[]): MonthSummary[] {
  const rows = new Map(months.map((month) => [month, { month, label: monthLabel(month), count: 0, invoicedCents: 0, collectedCents: 0 }]));
  for (const invoice of counted(data)) {
    const invoiced = rows.get(invoice.invoiceDate.slice(0, 7));
    if (invoiced) {
      invoiced.count += 1;
      invoiced.invoicedCents += invoice.snapshot.totalCents;
    }
    const collected = invoice.paidDate ? rows.get(invoice.paidDate.slice(0, 7)) : undefined;
    if (collected) collected.collectedCents += invoice.snapshot.totalCents;
  }
  return [...rows.values()];
}

/** Per client, for invoices dated in the given year. */
export function clientSummary(data: DataFile, year: string): ClientSummary[] {
  const rows = new Map<string, ClientSummary>();
  for (const invoice of counted(data)) {
    if (!invoice.invoiceDate.startsWith(year)) continue;
    const name = invoice.snapshot.billToName;
    const row = rows.get(name) ?? { client: name, count: 0, invoicedCents: 0, paidCents: 0, outstandingCents: 0 };
    row.count += 1;
    row.invoicedCents += invoice.snapshot.totalCents;
    if (invoice.paidDate) row.paidCents += invoice.snapshot.totalCents;
    else row.outstandingCents += invoice.snapshot.totalCents;
    rows.set(name, row);
  }
  return [...rows.values()].sort((a, b) => b.invoicedCents - a.invoicedCents || a.client.localeCompare(b.client));
}

/** Unpaid finalized invoices, the most overdue first. */
export function openInvoices(data: DataFile, today: string): OpenInvoice[] {
  return counted(data)
    .filter((invoice) => !invoice.paidDate)
    .map((invoice) => ({
      id: invoice.id,
      number: invoice.number,
      client: invoice.snapshot.billToName,
      dueDate: invoice.snapshot.dueDate,
      totalCents: invoice.snapshot.totalCents,
      status: statusLabel(invoice, today),
    }))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.number.localeCompare(b.number));
}

export function dashboard(data: DataFile, today: string): Dashboard {
  const open = openInvoices(data, today);
  const overdue = open.filter((invoice) => invoice.status === "Overdue");
  const months = monthlySummary(data, lastMonths(today));
  const thisMonth = months[months.length - 1];
  const sum = (list: { totalCents: number }[]) => list.reduce((total, invoice) => total + invoice.totalCents, 0);
  return {
    outstandingCents: sum(open),
    openCount: open.length,
    overdueCents: sum(overdue),
    overdueCount: overdue.length,
    invoicedThisMonthCents: thisMonth.invoicedCents,
    collectedThisMonthCents: thisMonth.collectedCents,
    months,
    open,
  };
}

/** Years that have invoices or payments, plus this year, newest first. */
export function reportYears(data: DataFile, today: string): string[] {
  const years = new Set([today.slice(0, 4)]);
  for (const invoice of counted(data)) {
    years.add(invoice.invoiceDate.slice(0, 4));
    if (invoice.paidDate) years.add(invoice.paidDate.slice(0, 4));
  }
  return [...years].sort().reverse();
}

/** Every month with any activity, oldest first. Used for the ledger's summary tab. */
export function activeMonths(data: DataFile, today: string): MonthSummary[] {
  const months = reportYears(data, today).reverse().flatMap(yearMonths);
  return monthlySummary(data, months).filter((row) => row.count > 0 || row.collectedCents > 0);
}
