import ExcelJS from "exceljs";
import { writeFileSafely } from "./files.ts";

export interface LedgerRow {
  number: string;
  client: string;
  /** YYYY-MM-DD */
  invoiceDate: string;
  /** YYYY-MM-DD */
  dueDate: string;
  totalCents: number;
  status: string;
  /** YYYY-MM-DD, if sent */
  sentDate?: string;
  /** YYYY-MM-DD, if paid */
  paidDate?: string;
}

export const LEDGER_FILE_NAME = "Invoice Ledger.xlsx";

function toDate(isoDate: string | undefined): Date | null {
  if (!isoDate) return null;
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export interface LedgerSummary {
  months: { label: string; count: number; invoicedCents: number; collectedCents: number }[];
  outstandingCents: number;
  overdueCents: number;
}

/**
 * Builds the ledger workbook. Tab 1 has one row per invoice with real dates
 * and numbers. Tab 2 is the monthly summary, the same figures as the app's
 * reports screen.
 */
export async function buildLedger(rows: LedgerRow[], summary?: LedgerSummary): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "CMT Invoices";
  const sheet = workbook.addWorksheet("Invoices", { views: [{ state: "frozen", ySplit: 1 }] });

  sheet.columns = [
    { header: "Invoice number", key: "number", width: 20 },
    { header: "Client", key: "client", width: 32 },
    { header: "Invoice date", key: "invoiceDate", width: 14, style: { numFmt: "mm/dd/yyyy" } },
    { header: "Due date", key: "dueDate", width: 14, style: { numFmt: "mm/dd/yyyy" } },
    { header: "Total", key: "total", width: 16, style: { numFmt: '"$"#,##0.00' } },
    { header: "Status", key: "status", width: 12 },
    { header: "Sent date", key: "sentDate", width: 14, style: { numFmt: "mm/dd/yyyy" } },
    { header: "Paid date", key: "paidDate", width: 14, style: { numFmt: "mm/dd/yyyy" } },
  ];
  sheet.getRow(1).font = { bold: true };

  for (const row of rows) {
    sheet.addRow({
      number: row.number,
      client: row.client,
      invoiceDate: toDate(row.invoiceDate),
      dueDate: toDate(row.dueDate),
      total: row.totalCents / 100,
      status: row.status,
      sentDate: toDate(row.sentDate),
      paidDate: toDate(row.paidDate),
    });
  }
  sheet.autoFilter = { from: "A1", to: "H1" };

  if (summary) {
    const money = { numFmt: '"$"#,##0.00' };
    const tab = workbook.addWorksheet("Monthly summary", { views: [{ state: "frozen", ySplit: 1 }] });
    tab.columns = [
      { header: "Month", key: "month", width: 16 },
      { header: "Invoices", key: "count", width: 11 },
      { header: "Invoiced", key: "invoiced", width: 16, style: money },
      { header: "Collected", key: "collected", width: 16, style: money },
    ];
    tab.getRow(1).font = { bold: true };
    for (const month of summary.months) {
      tab.addRow({ month: month.label, count: month.count, invoiced: month.invoicedCents / 100, collected: month.collectedCents / 100 });
    }
    tab.addRow({});
    tab.addRow({ month: "Outstanding now", invoiced: summary.outstandingCents / 100 }).font = { bold: true };
    tab.addRow({ month: "Overdue now", invoiced: summary.overdueCents / 100 }).font = { bold: true };
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** Rewrites the ledger file. Throws FileInUseError if Excel has it open. */
export async function writeLedger(path: string, rows: LedgerRow[], summary?: LedgerSummary): Promise<void> {
  await writeFileSafely(path, await buildLedger(rows, summary));
}
