import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMoney, parseQuantity, formatMoneyInput } from "./invoiceMath.ts";
import type { DataFile, DraftInput } from "./model.ts";
import {
  applyAction,
  emptyData,
  finalizeInvoice,
  invoiceTotalCents,
  parseDataFile,
  statusLabel,
  UserError,
  type Context,
} from "./store.ts";

function context(today = "2027-01-15"): Context {
  let counter = 0;
  return { newId: () => `id-${++counter}-${Math.random().toString(36).slice(2, 8)}`, now: `${today}T12:00:00.000Z`, today };
}

function seeded(): { data: DataFile; clientId: string; ctx: Context } {
  const ctx = context();
  let data = applyAction(emptyData(), {
    type: "saveSettings",
    settings: { businessName: "Can't Miss Talent", fromLines: ["1 Main St", "Fort Worth, TX"], paymentInstructions: "ACH or wire.", closingLine: "Thanks.", defaultNetDays: 30 },
  }, ctx).data;
  const saved = applyAction(data, {
    type: "saveClient",
    client: { name: "  Acme Corp  ", attention: "AP", addressLines: ["5 Elm St", "", "Dallas, TX"], email: "", defaultNetDays: null, notes: "" },
  }, ctx);
  return { data: saved.data, clientId: saved.id!, ctx };
}

function draft(clientId: string, overrides: Partial<DraftInput> = {}): DraftInput {
  return {
    clientId,
    invoiceDate: "2027-01-15",
    netDays: 30,
    poNumber: "",
    lines: [{ description: "Placement fee", detail: "", quantity: 1, rateCents: 2400000 }],
    discountCents: 0,
    taxRateBps: 0,
    notes: "",
    ...overrides,
  };
}

test("money and quantity typed into the form", () => {
  assert.equal(parseMoney("$24,000"), 2400000);
  assert.equal(parseMoney("24000.5"), 2400050);
  assert.equal(parseMoney(" 1,234.56 "), 123456);
  assert.equal(parseMoney(".75"), 75);
  assert.equal(parseMoney("0"), 0);
  assert.equal(parseMoney(""), null);
  assert.equal(parseMoney("abc"), null);
  assert.equal(parseMoney("12.345"), null);
  assert.equal(parseMoney("-5"), null);
  assert.equal(parseQuantity("2.5"), 2.5);
  assert.equal(parseQuantity("1,000"), 1000);
  assert.equal(parseQuantity("1.2345"), null);
  assert.equal(formatMoneyInput(2400050), "24,000.50");
});

test("clients: cleaned on save, required name, edit keeps id", () => {
  const { data, clientId, ctx } = seeded();
  assert.equal(data.clients[0].name, "Acme Corp");
  assert.deepEqual(data.clients[0].addressLines, ["5 Elm St", "Dallas, TX"]);
  const edited = applyAction(data, { type: "saveClient", client: { ...data.clients[0], name: "Acme Inc" } }, ctx);
  assert.equal(edited.data.clients.length, 1);
  assert.equal(edited.id, clientId);
  assert.throws(() => applyAction(data, { type: "saveClient", client: { ...data.clients[0], id: undefined, name: " " } }, ctx), UserError);
});

test("drafts: save, edit, blank rows dropped, bad input refused", () => {
  const { data, clientId, ctx } = seeded();
  const first = applyAction(data, {
    type: "saveDraft",
    draft: draft(clientId, { lines: [{ description: "Fee", detail: "", quantity: 1, rateCents: 100 }, { description: "", detail: "", quantity: 1, rateCents: 0 }] }),
  }, ctx);
  assert.equal(first.data.invoices[0].lines.length, 1);
  assert.equal(first.data.invoices[0].number, null);
  const again = applyAction(first.data, { type: "saveDraft", draft: draft(clientId, { id: first.id, poNumber: "PO-1" }) }, ctx);
  assert.equal(again.data.invoices.length, 1);
  assert.equal(again.data.invoices[0].poNumber, "PO-1");
  assert.throws(() => applyAction(data, { type: "saveDraft", draft: draft(clientId, { invoiceDate: "2027-02-30" }) }, ctx), UserError);
  assert.throws(() => applyAction(data, { type: "saveDraft", draft: draft(clientId, { lines: [{ description: "x", detail: "", quantity: 1, rateCents: 10.5 }] }) }, ctx), UserError);
  assert.throws(() => applyAction(data, { type: "saveDraft", draft: draft("no-such-client") }, ctx), UserError);
});

test("finalize: sequential numbers, frozen snapshot, locked afterwards", () => {
  const { data, clientId, ctx } = seeded();
  let current = data;
  const numbers: string[] = [];
  for (let i = 0; i < 3; i++) {
    const saved = applyAction(current, { type: "saveDraft", draft: draft(clientId) }, ctx);
    const done = finalizeInvoice(saved.data, saved.id!, ctx);
    numbers.push(done.invoice.number!);
    current = done.data;
  }
  assert.deepEqual(numbers, ["INV-2027-01-001", "INV-2027-01-002", "INV-2027-01-003"]);
  const invoice = current.invoices[0];
  assert.equal(invoice.status, "finalized");
  assert.equal(invoice.snapshot!.billToName, "Acme Corp");
  assert.equal(invoice.snapshot!.dueDate, "2027-02-14");
  assert.equal(invoice.snapshot!.totalCents, 2400000);

  // Later edits to the client or settings do not change what was printed.
  const renamed = applyAction(current, { type: "saveClient", client: { ...current.clients[0], name: "Renamed" } }, ctx).data;
  assert.equal(renamed.invoices[0].snapshot!.billToName, "Acme Corp");

  assert.throws(() => applyAction(current, { type: "saveDraft", draft: draft(clientId, { id: invoice.id }) }, ctx), /finalized/);
  assert.throws(() => applyAction(current, { type: "deleteDraft", id: invoice.id }, ctx), UserError);
  assert.throws(() => finalizeInvoice(current, invoice.id, ctx), /already/);
});

test("finalize: a new month restarts the counter and old numbers are never reused", () => {
  const { data, clientId, ctx } = seeded();
  const jan = applyAction(data, { type: "saveDraft", draft: draft(clientId) }, ctx);
  let current = finalizeInvoice(jan.data, jan.id!, ctx).data;
  const feb = applyAction(current, { type: "saveDraft", draft: draft(clientId, { invoiceDate: "2027-02-03" }) }, ctx);
  const febDone = finalizeInvoice(feb.data, feb.id!, ctx);
  assert.equal(febDone.invoice.number, "INV-2027-02-001");
  current = febDone.data;
  // Even if an invoice record disappeared, its number stays used.
  current.invoices = current.invoices.filter((invoice) => invoice.number !== "INV-2027-01-001");
  const again = applyAction(current, { type: "saveDraft", draft: draft(clientId) }, ctx);
  assert.equal(finalizeInvoice(again.data, again.id!, ctx).invoice.number, "INV-2027-01-002");
});

test("finalize: refuses when something is missing", () => {
  const { data, clientId, ctx } = seeded();
  const noLines = applyAction(data, { type: "saveDraft", draft: draft(clientId, { lines: [] }) }, ctx);
  assert.throws(() => finalizeInvoice(noLines.data, noLines.id!, ctx), /line item/);
  const noClient = applyAction(data, { type: "saveDraft", draft: draft("") }, ctx);
  assert.throws(() => finalizeInvoice(noClient.data, noClient.id!, ctx), /client/);
  const bigDiscount = applyAction(data, { type: "saveDraft", draft: draft(clientId, { discountCents: 9999999999 }) }, ctx);
  assert.throws(() => finalizeInvoice(bigDiscount.data, bigDiscount.id!, ctx), /discount/);
  const blank = applyAction(emptyData(), { type: "saveClient", client: { name: "X", attention: "", addressLines: [], email: "", defaultNetDays: null, notes: "" } }, ctx);
  const d = applyAction(blank.data, { type: "saveDraft", draft: draft(blank.id!) }, ctx);
  assert.throws(() => finalizeInvoice(d.data, d.id!, ctx), /business name/);
});

test("totals with fractional quantity, discount and tax match a hand calculation", () => {
  const { data, clientId, ctx } = seeded();
  // 2.5 x 33.33 = 83.325 -> 83.33 ; 3 x 19.99 = 59.97 ; subtotal 143.30
  // less 10.00 = 133.30 ; tax 8.25% = 10.99725 -> 11.00 ; total 144.30
  const saved = applyAction(data, {
    type: "saveDraft",
    draft: draft(clientId, {
      lines: [
        { description: "Hours", detail: "", quantity: 2.5, rateCents: 3333 },
        { description: "Reports", detail: "", quantity: 3, rateCents: 1999 },
      ],
      discountCents: 1000,
      taxRateBps: 825,
    }),
  }, ctx);
  assert.equal(invoiceTotalCents(saved.data.invoices[0]), 14430);
  assert.equal(finalizeInvoice(saved.data, saved.id!, ctx).invoice.snapshot!.totalCents, 14430);
});

test("clients with invoices are archived, not deleted", () => {
  const { data, clientId, ctx } = seeded();
  const saved = applyAction(data, { type: "saveDraft", draft: draft(clientId) }, ctx);
  assert.throws(() => applyAction(saved.data, { type: "deleteClient", id: clientId }, ctx), /Archive/);
  assert.equal(applyAction(saved.data, { type: "archiveClient", id: clientId, archived: true }, ctx).data.clients[0].archived, true);
  assert.equal(applyAction(data, { type: "deleteClient", id: clientId }, ctx).data.clients.length, 0);
});

test("saved line items and templates", () => {
  const { data, clientId, ctx } = seeded();
  const item = applyAction(data, { type: "saveSavedItem", item: { description: "Placement fee", detail: "", rateCents: 2400000 } }, ctx);
  assert.equal(item.data.savedLineItems.length, 1);
  const template = applyAction(item.data, {
    type: "saveTemplate",
    template: { name: "Standard placement", clientId, netDays: 30, lines: draft(clientId).lines, notes: "" },
  }, ctx);
  assert.equal(template.data.templates[0].lines.length, 1);
  assert.throws(() => applyAction(template.data, {
    type: "saveTemplate",
    template: { name: "standard placement", clientId: "", netDays: null, lines: [], notes: "" },
  }, ctx), /already/);
  // Deleting the client clears it from the template instead of breaking it.
  const cleared = applyAction(template.data, { type: "deleteClient", id: clientId }, ctx).data;
  assert.equal(cleared.templates[0].clientId, "");
  assert.equal(applyAction(template.data, { type: "deleteTemplate", id: template.id! }, ctx).data.templates.length, 0);
});

test("duplicate makes a fresh draft dated today", () => {
  const { data, clientId, ctx } = seeded();
  const saved = applyAction(data, { type: "saveDraft", draft: draft(clientId, { invoiceDate: "2026-11-02" }) }, ctx);
  const done = finalizeInvoice(saved.data, saved.id!, ctx);
  const copy = applyAction(done.data, { type: "duplicateInvoice", id: saved.id! }, ctx);
  const duplicate = copy.data.invoices.find((invoice) => invoice.id === copy.id)!;
  assert.equal(duplicate.status, "draft");
  assert.equal(duplicate.number, null);
  assert.equal(duplicate.invoiceDate, "2027-01-15");
  assert.equal(duplicate.snapshot, null);
  assert.equal(copy.data.invoices.length, 2);
});

test("status shown to the user", () => {
  const { data, clientId, ctx } = seeded();
  const saved = applyAction(data, { type: "saveDraft", draft: draft(clientId) }, ctx);
  assert.equal(statusLabel(saved.data.invoices[0], "2027-01-15"), "Draft");
  const invoice = finalizeInvoice(saved.data, saved.id!, ctx).invoice; // due 2027-02-14
  assert.equal(statusLabel(invoice, "2027-02-14"), "Finalized");
  assert.equal(statusLabel(invoice, "2027-02-15"), "Overdue");
  assert.equal(statusLabel({ ...invoice, sentDate: "2027-01-16" }, "2027-01-20"), "Sent");
  assert.equal(statusLabel({ ...invoice, paidDate: "2027-03-01" }, "2027-03-02"), "Paid");
  assert.equal(statusLabel({ ...invoice, status: "void" }, "2027-03-02"), "Void");
});

test("data file: round trip, older files get new fields, damaged files are refused", () => {
  const { data } = seeded();
  assert.deepEqual(parseDataFile(JSON.parse(JSON.stringify(data))), data);
  const older = parseDataFile({ schemaVersion: 1, clients: [] });
  assert.equal(older.settings.defaultNetDays, 30);
  assert.deepEqual(older.invoices, []);
  assert.throws(() => parseDataFile({ schemaVersion: 2 }));
  assert.throws(() => parseDataFile({ schemaVersion: 1, invoices: "oops" }));
  assert.throws(() => parseDataFile(null));
});

test("the original data is never changed in place", () => {
  const { data, clientId, ctx } = seeded();
  const before = JSON.stringify(data);
  applyAction(data, { type: "saveDraft", draft: draft(clientId) }, ctx);
  assert.equal(JSON.stringify(data), before);
});
