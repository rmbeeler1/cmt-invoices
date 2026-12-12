import { test } from "node:test";
import assert from "node:assert/strict";
import { invoicePdfFileName, invoiceYearFolder, safeFileNamePart } from "./fileNames.ts";

test("strips characters Windows does not allow", () => {
  assert.equal(safeFileNamePart('Acme: Sales/Ops <West>'), "Acme Sales Ops West");
  assert.equal(safeFileNamePart('A\\B|C?D*E"F'), "A B C D E F");
});

test("trims trailing dots and spaces", () => {
  assert.equal(safeFileNamePart("Acme Inc."), "Acme Inc");
  assert.equal(safeFileNamePart("  Acme   Corp  "), "Acme Corp");
});

test("falls back when nothing usable is left or the name is reserved", () => {
  assert.equal(safeFileNamePart("???"), "Client");
  assert.equal(safeFileNamePart("CON"), "Client");
  assert.equal(safeFileNamePart("lpt1"), "Client");
});

test("caps length", () => {
  assert.equal(safeFileNamePart("x".repeat(200)).length, 60);
});

test("invoice file name and year folder", () => {
  assert.equal(invoicePdfFileName("INV-2026-12-001", "Sample Client Co."), "INV-2026-12-001 Sample Client Co.pdf");
  assert.equal(invoiceYearFolder("2026-12-12"), "2026");
  assert.throws(() => invoiceYearFolder("12/12/2026"));
});
