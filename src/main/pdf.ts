import { app, BrowserWindow } from "electron";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { escapeHtml } from "../../templates/invoice/renderInvoice.ts";

/**
 * Turns invoice HTML into a PDF using the app's own browser engine, so the
 * PDF matches the on-screen preview. Page size and margins come from the
 * template's CSS. The footer carries the invoice number and page numbers.
 */
export async function htmlToPdf(html: string, footerLabel: string): Promise<Buffer> {
  const tempDir = await mkdtemp(join(app.getPath("temp"), "cmt-invoice-"));
  const tempFile = join(tempDir, "invoice.html");
  await writeFile(tempFile, html, "utf8");

  const window = new BrowserWindow({
    show: false,
    width: 900,
    height: 1100,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });

  try {
    await window.loadFile(tempFile);
    // Make sure the embedded fonts are ready before the page is captured.
    await window.webContents.executeJavaScript("document.fonts.ready.then(() => true)");
    return await window.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate:
        `<div style="width:100%;padding:0 0.65in;display:flex;justify-content:space-between;` +
        `font-family:Arial,sans-serif;font-size:7pt;color:#64748D;">` +
        `<span>${escapeHtml(footerLabel)}</span>` +
        `<span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
    });
  } finally {
    window.destroy();
    await rm(tempDir, { recursive: true, force: true });
  }
}
