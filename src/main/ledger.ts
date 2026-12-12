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

/** Builds the ledger workbook: one row per invoice, real dates and numbers. */
export async function buildLedger(rows: LedgerRow[]): Promise<Buffer> {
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

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** Rewrites the ledger file. Throws FileInUseError if Excel has it open. */
export async function writeLedger(path: string, rows: LedgerRow[]): Promise<void> {
  await writeFileSafely(path, await buildLedger(rows));
}
