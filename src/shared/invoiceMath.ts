// Invoice math. All money is whole cents (integers) so totals never drift.
// Dates are plain "YYYY-MM-DD" strings handled in UTC so a time zone can
// never shift an invoice or due date by a day.

export interface LineItem {
  description: string;
  detail?: string;
  /** Quantity, up to 3 decimal places (for example 1, 2.5, 0.125). */
  quantity: number;
  /** Rate per unit in whole cents. */
  rateCents: number;
}

export interface InvoiceAmountsInput {
  lineItems: LineItem[];
  /** Flat discount in whole cents. Optional. */
  discountCents?: number;
  /** Tax rate in basis points (825 = 8.25%). Optional, off by default. */
  taxRateBps?: number;
}

export interface InvoiceAmounts {
  lineAmountsCents: number[];
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
}

function assertWholeCents(value: number, label: string): void {
  if (!Number.isInteger(value)) {
    throw new Error(`${label} must be whole cents, got ${value}`);
  }
}

/** quantity x rate, rounded half up to the nearest cent. */
export function lineAmountCents(item: LineItem): number {
  assertWholeCents(item.rateCents, "rateCents");
  if (!Number.isFinite(item.quantity) || item.quantity < 0) {
    throw new Error(`quantity must be zero or more, got ${item.quantity}`);
  }
  // Work in thousandths of a unit so 2.5 or 0.125 never hits float error.
  const quantityMilli = Math.round(item.quantity * 1000);
  const product = BigInt(quantityMilli) * BigInt(item.rateCents);
  const half = product >= 0n ? 500n : -500n;
  return Number((product + half) / 1000n);
}

export function computeAmounts(input: InvoiceAmountsInput): InvoiceAmounts {
  const lineAmountsCents = input.lineItems.map(lineAmountCents);
  const subtotalCents = lineAmountsCents.reduce((sum, n) => sum + n, 0);
  const discountCents = input.discountCents ?? 0;
  assertWholeCents(discountCents, "discountCents");
  if (discountCents < 0 || discountCents > subtotalCents) {
    throw new Error("discount must be between zero and the subtotal");
  }
  const taxable = subtotalCents - discountCents;
  const taxRateBps = input.taxRateBps ?? 0;
  if (!Number.isInteger(taxRateBps) || taxRateBps < 0) {
    throw new Error("taxRateBps must be a whole number, zero or more");
  }
  const taxCents = Number((BigInt(taxable) * BigInt(taxRateBps) + 5000n) / 10000n);
  return {
    lineAmountsCents,
    subtotalCents,
    discountCents,
    taxCents,
    totalCents: taxable + taxCents,
  };
}

/** 2450000 -> "$24,500.00" */
export function formatMoney(cents: number): string {
  assertWholeCents(cents, "cents");
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const rest = (abs % 100).toString().padStart(2, "0");
  return `${negative ? "-" : ""}$${dollars}.${rest}`;
}

/** 1 -> "1", 2.5 -> "2.5", 0.125 -> "0.125" */
export function formatQuantity(quantity: number): string {
  return (Math.round(quantity * 1000) / 1000).toString();
}

function parseDate(isoDate: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) throw new Error(`date must be YYYY-MM-DD, got ${isoDate}`);
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (date.getUTCMonth() !== Number(m) - 1 || date.getUTCDate() !== Number(d)) {
    throw new Error(`not a real calendar date: ${isoDate}`);
  }
  return date;
}

/** Invoice date plus net days. addDays("2026-12-15", 30) -> "2027-01-14" */
export function addDays(isoDate: string, days: number): string {
  if (!Number.isInteger(days) || days < 0) {
    throw new Error(`net days must be a whole number, zero or more, got ${days}`);
  }
  const date = parseDate(isoDate);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "2027-01-11" -> "January 11, 2027" */
export function formatDate(isoDate: string): string {
  const date = parseDate(isoDate);
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

/** 0 -> "Due on receipt", 30 -> "Net 30" */
export function formatTerms(netDays: number): string {
  return netDays === 0 ? "Due on receipt" : `Net ${netDays}`;
}

/** "$24,000.50" -> 2400050. Returns null if the text is not a money amount. */
export function parseMoney(input: string): number | null {
  const cleaned = input.replace(/[$,\s]/g, "");
  if (cleaned === "") return null;
  const match = /^(\d{0,9})(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match || (match[1] === "" && match[2] === undefined)) return null;
  return Number(match[1] || "0") * 100 + Number((match[2] ?? "").padEnd(2, "0") || "0");
}

/** "2.5" -> 2.5. Up to 3 decimal places. Returns null if not a quantity. */
export function parseQuantity(input: string): number | null {
  const cleaned = input.replace(/[,\s]/g, "");
  if (!/^\d{1,7}(\.\d{1,3})?$/.test(cleaned)) return null;
  return Number(cleaned);
}

/** 2400050 -> "24,000.50", for showing an amount inside a form field. */
export function formatMoneyInput(cents: number): string {
  return formatMoney(cents).replace("$", "");
}

/** Today's date on this computer as YYYY-MM-DD. */
export function todayIso(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}
