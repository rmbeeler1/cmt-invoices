import { test } from "node:test";
import assert from "node:assert/strict";
import { formatInvoiceNumber, nextInvoiceNumber } from "./numbering.ts";

test("format: year, month, counter", () => {
  assert.equal(formatInvoiceNumber("2026-12-12", 1), "INV-2026-12-001");
  assert.equal(formatInvoiceNumber("2027-01-05", 14), "INV-2027-01-014");
  assert.equal(formatInvoiceNumber("2027-01-05", 1234), "INV-2027-01-1234");
  assert.throws(() => formatInvoiceNumber("2027-1-5", 1));
  assert.throws(() => formatInvoiceNumber("2027-01-05", 0));
});

test("next number: first of the month starts at 001", () => {
  assert.equal(nextInvoiceNumber("2027-01-05", []), "INV-2027-01-001");
  assert.equal(nextInvoiceNumber("2027-01-05", ["INV-2026-12-001", "INV-2026-12-002"]), "INV-2027-01-001");
});

test("next number: continues within the month and never fills a gap", () => {
  const issued = ["INV-2027-01-001", "INV-2027-01-002", "INV-2027-01-004"]; // 003 was voided and removed from view
  assert.equal(nextInvoiceNumber("2027-01-28", issued), "INV-2027-01-005");
});

test("next number: sorts in date order as plain text", () => {
  const numbers = ["INV-2027-02-001", "INV-2026-12-002", "INV-2027-01-010", "INV-2026-12-001"];
  assert.deepEqual([...numbers].sort(), ["INV-2026-12-001", "INV-2026-12-002", "INV-2027-01-010", "INV-2027-02-001"]);
});
