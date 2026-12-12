import { access } from "node:fs/promises";
import { join } from "node:path";
import { invoicePdfFileName, invoiceYearFolder } from "../shared/fileNames.ts";
import type { DataFile, DraftInput, Invoice } from "../shared/model.ts";
import { printDetails, statusLabel, UserError } from "../shared/store.ts";
import { todayIso } from "../shared/invoiceMath.ts";
import { renderInvoiceHtml, type InvoiceData } from "../../templates/invoice/renderInvoice.ts";
import { writeFileSafely } from "./files.ts";
import type { LedgerRow, LedgerSummary } from "./ledger.ts";
import { activeMonths, dashboard } from "../shared/reports.ts";
import { htmlToPdf } from "./pdf.ts";
import { defaultLogoDataUri, templateAssets } from "./templateAssets.ts";

type Printable = Pick<
  Invoice,
  "clientId" | "invoiceDate" | "netDays" | "poNumber" | "lines" | "discountCents" | "taxRateBps" | "notes" | "snapshot"
> & { number: string | null; status: Invoice["status"] };

/** The HTML an invoice prints as. Drafts and voided invoices carry a watermark. */
export function invoiceHtml(data: DataFile, invoice: Printable): string {
  const details = printDetails(data, invoice);
  const page: InvoiceData = {
    number: invoice.number ?? "DRAFT",
    watermark: invoice.status === "draft" ? "DRAFT" : invoice.status === "void" ? "VOID" : undefined,
    invoiceDate: invoice.invoiceDate,
    dueDate: details.dueDate,
    netDays: invoice.netDays,
    poNumber: invoice.poNumber || undefined,
    from: { name: details.fromName, lines: details.fromLines, logoDataUri: defaultLogoDataUri },
    billTo: { name: details.billToName, attention: details.billToAttention || undefined, lines: details.billToLines },
    lineItems: invoice.lines,
    discountCents: invoice.discountCents,
    taxRateBps: invoice.taxRateBps,
    paymentInstructions: details.paymentInstructions,
    notes: invoice.notes,
    closingLine: details.closingLine,
  };
  return renderInvoiceHtml(page, templateAssets);
}

/** Preview of whatever is in the form right now, valid or not. */
export function draftHtml(data: DataFile, draft: DraftInput): string {
  const safeNumber = (value: unknown, fallback = 0) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);
  const lines = (Array.isArray(draft?.lines) ? draft.lines : [])
    .filter((line) => line && (String(line.description ?? "") !== "" || String(line.detail ?? "") !== ""))
    .map((line) => ({
      description: String(line.description ?? ""),
      detail: String(line.detail ?? ""),
      quantity: Math.max(0, safeNumber(line.quantity)),
      rateCents: Math.max(0, Math.round(safeNumber(line.rateCents))),
    }));
  const subtotalGuess = lines.reduce((sum, line) => sum + line.quantity * line.rateCents, 0);
  const invoiceDate = /^\d{4}-\d{2}-\d{2}$/.test(String(draft?.invoiceDate)) ? draft.invoiceDate : todayIso();
  try {
    return invoiceHtml(data, {
      number: null,
      status: "draft",
      clientId: String(draft?.clientId ?? ""),
      invoiceDate,
      netDays: Math.min(365, Math.max(0, Math.round(safeNumber(draft?.netDays, 30)))),
      poNumber: String(draft?.poNumber ?? ""),
      lines,
      // A discount bigger than the subtotal is shown as no discount until it is fixed.
      discountCents: Math.min(Math.max(0, Math.round(safeNumber(draft?.discountCents))), Math.floor(subtotalGuess)),
      taxRateBps: Math.min(5000, Math.max(0, Math.round(safeNumber(draft?.taxRateBps)))),
      notes: String(draft?.notes ?? ""),
      snapshot: null,
    });
  } catch (error) {
    throw new UserError(`The preview could not be drawn: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function pdfRelativePath(invoice: Invoice): string {
  return join("Invoices", invoiceYearFolder(invoice.invoiceDate), invoicePdfFileName(invoice.number!, invoice.snapshot!.billToName));
}

/** Renders a finalized invoice and saves its PDF. Returns the full path. */
export async function savePdf(data: DataFile, invoice: Invoice, folder: string): Promise<string> {
  const pdf = await htmlToPdf(invoiceHtml(data, invoice), invoice.number!);
  if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error("The PDF came out empty or damaged.");
  const path = join(folder, invoice.pdfFile ?? pdfRelativePath(invoice));
  await writeFileSafely(path, pdf);
  return path;
}

/** Full path of an invoice's PDF, saving it again first if the file has gone missing. */
export async function ensurePdf(data: DataFile, invoice: Invoice, folder: string): Promise<string> {
  if (invoice.status === "draft" || !invoice.pdfFile) throw new UserError("This invoice has no PDF yet. Finalize it first.");
  const path = join(folder, invoice.pdfFile);
  try {
    await access(path);
    return path;
  } catch {
    return savePdf(data, invoice, folder);
  }
}

export function ledgerSummary(data: DataFile): LedgerSummary {
  const today = todayIso();
  const totals = dashboard(data, today);
  return { months: activeMonths(data, today), outstandingCents: totals.outstandingCents, overdueCents: totals.overdueCents };
}

/** One ledger row per numbered invoice, oldest first. */
export function ledgerRows(data: DataFile): LedgerRow[] {
  const today = todayIso();
  return data.invoices
    .filter((invoice) => invoice.number && invoice.snapshot)
    .sort((a, b) => a.number!.localeCompare(b.number!))
    .map((invoice) => ({
      number: invoice.number!,
      client: invoice.snapshot!.billToName,
      invoiceDate: invoice.invoiceDate,
      dueDate: invoice.snapshot!.dueDate,
      totalCents: invoice.snapshot!.totalCents,
      status: statusLabel(invoice, today),
      sentDate: invoice.sentDate ?? undefined,
      paidDate: invoice.paidDate ?? undefined,
    }));
}
