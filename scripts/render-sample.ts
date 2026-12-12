// Renders the sample invoices to PDF so the template can be reviewed.
// Usage: npm run sample
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { addDays } from "../src/shared/invoiceMath.ts";
import { renderInvoiceHtml, type InvoiceData, type TemplateAssets } from "../templates/invoice/renderInvoice.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dataUri = (path: string, mime: string) =>
  `data:${mime};base64,${readFileSync(join(root, path)).toString("base64")}`;

const assets: TemplateAssets = {
  css: readFileSync(join(root, "templates/invoice/invoice.css"), "utf8"),
  fonts: [
    ...[400, 500, 600, 700].map((weight) => ({
      family: "Inter",
      weight,
      dataUri: dataUri(`assets/fonts/inter-latin-${weight}-normal.woff2`, "font/woff2"),
    })),
    {
      family: "Archivo Black",
      weight: 400,
      dataUri: dataUri("assets/fonts/archivo-black-latin-400-normal.woff2", "font/woff2"),
    },
  ],
};

const logo = dataUri("assets/branding/cmt-logo-horizontal.png", "image/png");
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome" });
mkdirSync(join(root, "out"), { recursive: true });

// With no arguments, render the two samples. Otherwise render each JSON file
// given (paths relative to the project root) into out/.
const inputs = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["samples/sample-invoice.json", "samples/long-invoice.json"];

for (const input of inputs) {
  const name = basename(input, ".json");
  const raw = JSON.parse(readFileSync(join(root, input), "utf8"));
  const invoice: InvoiceData = {
    ...raw,
    dueDate: addDays(raw.invoiceDate, raw.netDays),
    from: { ...raw.from, logoDataUri: logo },
  };
  const html = renderInvoiceHtml(invoice, assets);
  writeFileSync(join(root, `out/${name}.html`), html);
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({
    path: join(root, `out/${name}.pdf`),
    preferCSSPageSize: true,
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: "<span></span>",
    footerTemplate:
      `<div style="width:100%;padding:0 0.65in;display:flex;justify-content:space-between;` +
      `font-family:Arial,sans-serif;font-size:7pt;color:#64748D;">` +
      `<span>${invoice.number}</span>` +
      `<span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
  });
  await page.close();
  console.log(`wrote out/${name}.pdf`);
}
await browser.close();
