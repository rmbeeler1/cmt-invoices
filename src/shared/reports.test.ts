import { test } from "node:test";
import assert from "node:assert/strict";
import type { DataFile } from "./model.ts";
import { activeMonths, clientSummary, dashboard, lastMonths, monthlySummary, reportYears, yearMonths } from "./reports.ts";
import { applyAction, emptyData, finalizeInvoice, restoreFrom, UserError, type Context } from "./store.ts";

let counter = 0;
const ctx = (today: string): Context => ({ newId: () => `id-${++counter}`, now: `${today}T12:00:00.000Z`, today });

/** Builds a small book of invoices with known totals. */
function book(): { data: DataFile; ids: Record<string, string> } {
  const c = ctx("2027-01-01");
  let data = applyAction(emptyData(), {
    type: "saveSettings",
    settings: { businessName: "CMT", fromLines: [], paymentInstructions: "", closingLine: "", defaultNetDays: 30 },
  }, c).data;
  const client = (name: string) => {
    const saved = applyAction(data, { type: "saveClient", client: { name, attention: "", addressLines: [], email: "", defaultNetDays: null, notes: "" } }, c);
    data = saved.data;
    return saved.id!;
  };
  const acme = client("Acme");
  const bolt = client("Bolt");
  const ids: Record<string, string> = {};
  const invoice = (key: string, clientId: string, date: string, dollars: number, netDays = 30) => {
    const saved = applyAction(data, {
      type: "saveDraft",
      draft: { clientId, invoiceDate: date, netDays, poNumber: "", lines: [{ description: "Fee", detail: "", quantity: 1, rateCents: dollars * 100 }], discountCents: 0, taxRateBps: 0, notes: "" },
    }, c);
    data = finalizeInvoice(saved.data, saved.id!, c).data;
    ids[key] = saved.id!;
  };
  invoice("a", acme, "2026-11-10", 1000); // paid in December
  invoice("b", acme, "2026-12-05", 2000); // paid in January
  invoice("c", bolt, "2026-12-20", 500, 15); // unpaid, due 2027-01-04, overdue on Jan 15
  invoice("d", bolt, "2027-01-10", 4000); // unpaid, due 2027-02-09
  invoice("e", bolt, "2027-01-12", 9999); // voided
  data = applyAction(data, { type: "setInvoiceDates", id: ids.a, sentDate: "2026-11-11", paidDate: "2026-12-02" }, c).data;
  data = applyAction(data, { type: "setInvoiceDates", id: ids.b, sentDate: null, paidDate: "2027-01-08" }, c).data;
  data = applyAction(data, { type: "voidInvoice", id: ids.e }, c).data;
  // A draft never counts.
  data = applyAction(data, {
    type: "saveDraft",
    draft: { clientId: acme, invoiceDate: "2027-01-14", netDays: 30, poNumber: "", lines: [{ description: "Draft", detail: "", quantity: 1, rateCents: 777700 }], discountCents: 0, taxRateBps: 0, notes: "" },
  }, c).data;
  return { data, ids };
}

test("month lists", () => {
  assert.deepEqual(lastMonths("2027-01-15", 3), ["2026-11", "2026-12", "2027-01"]);
  assert.equal(lastMonths("2027-01-15").length, 12);
  assert.equal(lastMonths("2027-01-15")[0], "2026-02");
  assert.deepEqual(yearMonths("2027").slice(0, 2), ["2027-01", "2027-02"]);
});

test("by month: invoiced by invoice date, collected by payment date, void and drafts left out", () => {
  const { data } = book();
  const rows = Object.fromEntries(monthlySummary(data, ["2026-11", "2026-12", "2027-01"]).map((row) => [row.month, row]));
  assert.deepEqual([rows["2026-11"].count, rows["2026-11"].invoicedCents, rows["2026-11"].collectedCents], [1, 100000, 0]);
  assert.deepEqual([rows["2026-12"].count, rows["2026-12"].invoicedCents, rows["2026-12"].collectedCents], [2, 250000, 100000]);
  assert.deepEqual([rows["2027-01"].count, rows["2027-01"].invoicedCents, rows["2027-01"].collectedCents], [1, 400000, 200000]);
  assert.equal(rows["2027-01"].label, "Jan 2027");
});

test("dashboard numbers match a hand count", () => {
  const { data } = book();
  const result = dashboard(data, "2027-01-15");
  // Unpaid: c (500) and d (4000). c was due Jan 4, so it is overdue.
  assert.equal(result.outstandingCents, 450000);
  assert.equal(result.openCount, 2);
  assert.equal(result.overdueCents, 50000);
  assert.equal(result.overdueCount, 1);
  assert.equal(result.invoicedThisMonthCents, 400000);
  assert.equal(result.collectedThisMonthCents, 200000);
  assert.deepEqual(result.open.map((invoice) => [invoice.client, invoice.status]), [["Bolt", "Overdue"], ["Bolt", "Finalized"]]);
  assert.equal(result.months.length, 12);
  // Everything invoiced minus everything collected equals what is outstanding.
  const all = monthlySummary(data, [...yearMonths("2026"), ...yearMonths("2027")]);
  const invoiced = all.reduce((sum, row) => sum + row.invoicedCents, 0);
  const collected = all.reduce((sum, row) => sum + row.collectedCents, 0);
  assert.equal(invoiced - collected, result.outstandingCents);
});

test("by client for a year", () => {
  const { data } = book();
  assert.deepEqual(clientSummary(data, "2026"), [
    { client: "Acme", count: 2, invoicedCents: 300000, paidCents: 300000, outstandingCents: 0 },
    { client: "Bolt", count: 1, invoicedCents: 50000, paidCents: 0, outstandingCents: 50000 },
  ]);
  assert.deepEqual(clientSummary(data, "2027"), [{ client: "Bolt", count: 1, invoicedCents: 400000, paidCents: 0, outstandingCents: 400000 }]);
  assert.deepEqual(reportYears(data, "2027-01-15"), ["2027", "2026"]);
  assert.deepEqual(activeMonths(data, "2027-01-15").map((row) => row.month), ["2026-11", "2026-12", "2027-01"]);
});

test("sent, paid and void rules", () => {
  const { data, ids } = book();
  const c = ctx("2027-01-15");
  assert.throws(() => applyAction(data, { type: "voidInvoice", id: ids.a }, c), /paid/);
  assert.throws(() => applyAction(data, { type: "voidInvoice", id: ids.e }, c), /already/);
  assert.throws(() => applyAction(data, { type: "setInvoiceDates", id: ids.e, sentDate: "2027-01-15", paidDate: null }, c), UserError);
  assert.throws(() => applyAction(data, { type: "setInvoiceDates", id: ids.d, sentDate: "2027-13-01", paidDate: null }, c), /sent date/);
  const cleared = applyAction(data, { type: "setInvoiceDates", id: ids.a, sentDate: null, paidDate: null }, c).data;
  assert.equal(dashboard(cleared, "2027-01-15").outstandingCents, 550000);
  // A voided invoice keeps its number out of circulation.
  assert.ok(data.issuedNumbers.includes(data.invoices.find((invoice) => invoice.id === ids.e)!.number!));
});

test("restoring a backup never frees up an invoice number", () => {
  const { data } = book();
  const older = structuredClone(data);
  older.invoices = older.invoices.slice(0, 2);
  older.issuedNumbers = older.issuedNumbers.slice(0, 2);
  const restored = restoreFrom(data, older);
  assert.equal(restored.invoices.length, 2);
  assert.deepEqual(restored.issuedNumbers, [...data.issuedNumbers].sort());
});
