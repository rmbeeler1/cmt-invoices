// Turns invoice data into one self-contained HTML page (styles, fonts and
// logos inlined). The same HTML is used for the on-screen preview and for the
// PDF, so what Anna sees is what the client gets.

import {
  computeAmounts,
  formatDate,
  formatMoney,
  formatQuantity,
  formatTerms,
  type LineItem,
} from "../../src/shared/invoiceMath.ts";

export interface Party {
  name: string;
  /** Address and contact lines, one per entry. */
  lines: string[];
  /** Optional logo as a data URI. */
  logoDataUri?: string;
}

export interface InvoiceData {
  number: string;
  /** YYYY-MM-DD */
  invoiceDate: string;
  /** YYYY-MM-DD */
  dueDate: string;
  netDays: number;
  poNumber?: string;
  from: Party;
  billTo: Party & { attention?: string };
  lineItems: LineItem[];
  discountCents?: number;
  taxRateBps?: number;
  paymentInstructions?: string;
  notes?: string;
  /** Line at the bottom. Leave out for the standard thank you. Empty hides it. */
  closingLine?: string;
  /** Optional watermark printed across every page, for example "SAMPLE" or "DRAFT". */
  watermark?: string;
}

export interface TemplateAssets {
  css: string;
  /** Font files as data URIs, keyed by "family-weight". */
  fonts: { family: string; weight: number; dataUri: string }[];
}

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Everything typed by a person is escaped before it joins the page. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

function safeImageSrc(dataUri: string | undefined): string | undefined {
  if (!dataUri) return undefined;
  return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUri) ? dataUri : undefined;
}

function linesHtml(lines: string[]): string {
  return lines
    .filter((line) => line.trim() !== "")
    .map((line) => `<div>${escapeHtml(line)}</div>`)
    .join("");
}

export function renderInvoiceHtml(invoice: InvoiceData, assets: TemplateAssets): string {
  const amounts = computeAmounts(invoice);
  const fromLogo = safeImageSrc(invoice.from.logoDataUri);
  const clientLogo = safeImageSrc(invoice.billTo.logoDataUri);

  const fontFaces = assets.fonts
    .map(
      (font) =>
        `@font-face{font-family:"${font.family}";font-weight:${font.weight};font-style:normal;` +
        `src:url(${font.dataUri}) format("woff2");}`,
    )
    .join("\n");

  const rows = invoice.lineItems
    .map((item, index) => {
      const detail = item.detail ? `<div class="detail">${escapeHtml(item.detail)}</div>` : "";
      return `<tr>
        <td class="col-desc"><div class="desc">${escapeHtml(item.description)}</div>${detail}</td>
        <td class="col-qty num">${escapeHtml(formatQuantity(item.quantity))}</td>
        <td class="col-rate num">${formatMoney(item.rateCents)}</td>
        <td class="col-amount num">${formatMoney(amounts.lineAmountsCents[index])}</td>
      </tr>`;
    })
    .join("\n");

  const discountRow =
    amounts.discountCents > 0
      ? `<div class="row"><span>Discount</span><span>-${formatMoney(amounts.discountCents)}</span></div>`
      : "";
  const taxRate = invoice.taxRateBps ?? 0;
  const taxRow =
    taxRate > 0
      ? `<div class="row"><span>Tax (${(taxRate / 100).toString()}%)</span><span>${formatMoney(amounts.taxCents)}</span></div>`
      : "";

  const poRow = invoice.poNumber
    ? `<div class="row"><dt>PO number</dt><dd>${escapeHtml(invoice.poNumber)}</dd></div>`
    : "";

  const payment = invoice.paymentInstructions?.trim();
  const notes = invoice.notes?.trim();
  const closingBlocks = [
    payment ? `<div class="block"><div class="label">How to pay</div><div class="text">${escapeHtml(payment)}</div></div>` : "",
    notes ? `<div class="block"><div class="label">Notes</div><div class="text">${escapeHtml(notes)}</div></div>` : "",
  ].filter(Boolean);
  const closing = closingBlocks.length
    ? `<section class="closing${closingBlocks.length === 1 ? " single" : ""}">${closingBlocks.join("")}</section>`
    : "";

  const closingLine = (invoice.closingLine ?? "Thank you for your business.").trim();
  const thanks = closingLine ? `<div class="thanks">${escapeHtml(closingLine)}</div>` : "";

  const headerBrand = fromLogo
    ? `<img class="logo" src="${fromLogo}" alt="${escapeHtml(invoice.from.name)}">`
    : `<div class="logo-text">${escapeHtml(invoice.from.name)}</div>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Invoice ${escapeHtml(invoice.number)}</title>
<style>
${fontFaces}
${assets.css}
</style>
</head>
<body>
${invoice.watermark ? `<div class="watermark">${escapeHtml(invoice.watermark)}</div>` : ""}
<div class="sheet">
  <header class="header">
    ${headerBrand}
    <div class="title">
      <h1>INVOICE</h1>
      <div class="number">${escapeHtml(invoice.number)}</div>
    </div>
  </header>

  <section class="parties">
    <div class="party">
      <div class="label">Bill to</div>
      <div class="name">${escapeHtml(invoice.billTo.name)}</div>
      <div class="lines">
        ${invoice.billTo.attention ? `<div>Attn: ${escapeHtml(invoice.billTo.attention)}</div>` : ""}
        ${linesHtml(invoice.billTo.lines)}
      </div>
      ${clientLogo ? `<img class="client-logo" src="${clientLogo}" alt="">` : ""}
    </div>
    <div class="party">
      <div class="label">From</div>
      <div class="name">${escapeHtml(invoice.from.name)}</div>
      <div class="lines">${linesHtml(invoice.from.lines)}</div>
    </div>
    <div class="details">
      <div class="label">Details</div>
      <dl>
        <div class="row"><dt>Invoice date</dt><dd>${formatDate(invoice.invoiceDate)}</dd></div>
        <div class="row"><dt>Terms</dt><dd>${formatTerms(invoice.netDays)}</dd></div>
        <div class="row"><dt>Due date</dt><dd>${formatDate(invoice.dueDate)}</dd></div>
        ${poRow}
      </dl>
    </div>
  </section>

  <section class="due">
    <div>
      <div class="label">Amount due</div>
      <div class="amount">${formatMoney(amounts.totalCents)}</div>
    </div>
    <div class="when">Due <strong>${formatDate(invoice.dueDate)}</strong></div>
  </section>

  <table class="items">
    <thead>
      <tr>
        <th class="col-desc">Description</th>
        <th class="col-qty num">Qty</th>
        <th class="col-rate num">Rate</th>
        <th class="col-amount num">Amount</th>
      </tr>
    </thead>
    <tbody>
${rows}
    </tbody>
  </table>

  <section class="totals">
    <div class="row"><span>Subtotal</span><span>${formatMoney(amounts.subtotalCents)}</span></div>
    ${discountRow}
    ${taxRow}
    <div class="row total"><span>Total due</span><span>${formatMoney(amounts.totalCents)}</span></div>
  </section>

  <div class="closing-wrap">
    ${closing}
    ${thanks}
  </div>
</div>
</body>
</html>`;
}
