// Gate 2 risk check: prove on a real Windows PC that the app can create its
// folders, save an invoice PDF and write the ledger file. Everything it
// creates is sample data and is marked as such.

import { mkdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import type { CheckResult, SpikeResult } from "../shared/api.ts";
import { invoicePdfFileName, invoiceYearFolder } from "../shared/fileNames.ts";
import { addDays, computeAmounts } from "../shared/invoiceMath.ts";
import { formatInvoiceNumber } from "../shared/numbering.ts";
import { renderInvoiceHtml, type InvoiceData } from "../../templates/invoice/renderInvoice.ts";
import { FileInUseError, writeFileSafely } from "./files.ts";
import { LEDGER_FILE_NAME, writeLedger } from "./ledger.ts";
import { htmlToPdf } from "./pdf.ts";
import { defaultLogoDataUri, templateAssets } from "./templateAssets.ts";

function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function sampleInvoice(): InvoiceData {
  const invoiceDate = todayIso();
  const netDays = 30;
  return {
    watermark: "SAMPLE",
    number: formatInvoiceNumber(invoiceDate, 1),
    invoiceDate,
    netDays,
    dueDate: addDays(invoiceDate, netDays),
    from: {
      name: "Can't Miss Talent",
      lines: ["[Street address]", "[City, State ZIP]"],
      logoDataUri: defaultLogoDataUri,
    },
    billTo: {
      name: "Sample Client Co.",
      attention: "Accounts Payable",
      lines: ["123 Example Street, Suite 400", "Dallas, TX 75201"],
    },
    lineItems: [
      {
        description: "Placement fee: Regional Sales Director",
        detail: "Sample line item. Fee per search agreement.",
        quantity: 1,
        rateCents: 2400000,
      },
    ],
    paymentInstructions:
      "Payment by ACH or wire transfer.\nBank details are provided separately.\nPlease include the invoice number with your payment.",
  };
}

export function sampleInvoiceHtml(): string {
  return renderInvoiceHtml(sampleInvoice(), templateAssets);
}

function describeError(error: unknown): string {
  if (error instanceof FileInUseError) {
    return "The file is open in another program. Close it (for example in Excel) and try again.";
  }
  return error instanceof Error ? error.message : String(error);
}

export async function runSpike(dataFolder: string): Promise<SpikeResult> {
  const checks: CheckResult[] = [];
  const invoice = sampleInvoice();
  const amounts = computeAmounts(invoice);

  const invoicesDir = join(dataFolder, "Invoices", invoiceYearFolder(invoice.invoiceDate));
  const pdfPath = join(invoicesDir, `SAMPLE ${invoicePdfFileName(invoice.number, invoice.billTo.name)}`);
  const ledgerPath = join(dataFolder, LEDGER_FILE_NAME);

  const step = async (label: string, action: () => Promise<string>): Promise<boolean> => {
    try {
      checks.push({ label, ok: true, detail: await action() });
      return true;
    } catch (error) {
      checks.push({ label, ok: false, detail: describeError(error) });
      return false;
    }
  };

  const foldersOk = await step("Create the folders", async () => {
    for (const dir of [invoicesDir, join(dataFolder, "data", "backups"), join(dataFolder, "Logos")]) {
      await mkdir(dir, { recursive: true });
    }
    return dataFolder;
  });

  if (foldersOk) {
    await step("Save the invoice PDF", async () => {
      const pdf = await htmlToPdf(renderInvoiceHtml(invoice, templateAssets), invoice.number);
      if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error("The PDF came out empty or damaged.");
      await writeFileSafely(pdfPath, pdf);
      const saved = await stat(pdfPath);
      return `${pdfPath} (${Math.round(saved.size / 1024)} KB)`;
    });

    await step("Write the ledger spreadsheet", async () => {
      await writeLedger(ledgerPath, [
        {
          number: invoice.number,
          client: invoice.billTo.name,
          invoiceDate: invoice.invoiceDate,
          dueDate: invoice.dueDate,
          totalCents: amounts.totalCents,
          status: "Sample",
        },
      ]);
      const saved = await readFile(ledgerPath);
      if (saved.subarray(0, 2).toString("latin1") !== "PK") throw new Error("The spreadsheet came out damaged.");
      return `${ledgerPath} (${Math.round(saved.length / 1024)} KB)`;
    });
  }

  return { ok: checks.every((check) => check.ok), checks };
}
