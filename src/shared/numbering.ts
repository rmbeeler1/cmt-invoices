// Invoice numbers look like INV-2026-12-001: year, month, then a counter
// that restarts each month. Year comes first so numbers sort in date order.
// A number is never reused, including after a void.

export function formatInvoiceNumber(isoDate: string, sequence: number): string {
  const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(isoDate);
  if (!match) throw new Error(`date must be YYYY-MM-DD, got ${isoDate}`);
  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new Error(`sequence must be a whole number, 1 or more, got ${sequence}`);
  }
  return `INV-${match[1]}-${match[2]}-${String(sequence).padStart(3, "0")}`;
}

/**
 * Next number for an invoice dated isoDate, given every number already issued
 * (voided ones included). Finds the highest counter used in that month and
 * adds one, so gaps left by voids are never filled.
 */
export function nextInvoiceNumber(isoDate: string, issuedNumbers: string[]): string {
  const prefix = formatInvoiceNumber(isoDate, 1).slice(0, -3);
  let highest = 0;
  for (const issued of issuedNumbers) {
    if (!issued.startsWith(prefix)) continue;
    const counter = Number(issued.slice(prefix.length));
    if (Number.isInteger(counter) && counter > highest) highest = counter;
  }
  return formatInvoiceNumber(isoDate, highest + 1);
}
