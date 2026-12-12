// Safe file names for Windows. Client names can contain characters Windows
// refuses in a file name, so every name that reaches the disk goes through here.

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** "Acme: Sales/Ops <West>" -> "Acme Sales Ops West" */
export function safeFileNamePart(value: string, maxLength = 60): string {
  let cleaned = value
    .replace(/[\\/:*?"<>|]/g, " ") // characters Windows does not allow
    .replace(/[\u0000-\u001f]/g, " ") // control characters
    .replace(/\s+/g, " ")
    .trim();
  cleaned = cleaned.slice(0, maxLength).trim();
  cleaned = cleaned.replace(/[. ]+$/g, ""); // Windows drops trailing dots and spaces
  if (cleaned === "" || RESERVED.test(cleaned)) return "Client";
  return cleaned;
}

/** "INV-2026-12-001 Acme Corp.pdf" */
export function invoicePdfFileName(invoiceNumber: string, clientName: string): string {
  return `${safeFileNamePart(invoiceNumber, 40)} ${safeFileNamePart(clientName)}.pdf`;
}

/** Year folder an invoice PDF is filed under, from its YYYY-MM-DD date. */
export function invoiceYearFolder(isoDate: string): string {
  const match = /^(\d{4})-\d{2}-\d{2}$/.exec(isoDate);
  if (!match) throw new Error(`date must be YYYY-MM-DD, got ${isoDate}`);
  return match[1];
}
